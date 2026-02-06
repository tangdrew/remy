/**
 * Tests for plan tracking functionality
 *
 * Focuses on edge cases and error handling for the updatePlanStep function.
 * Happy path testing is difficult due to AI integration, so we test the
 * plan-tracker logic directly with mocked database calls.
 */

import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ThreadPlan } from "@/types/thread";

// Create a chainable mock database interface
let mockLimitResponse: unknown[] = [];
let mockUpdateCalled = false;
let mockSetArg: unknown = null;

const createMockDbChain = () => {
	const chain = {
		select: mock(() => chain),
		from: mock(() => chain),
		where: mock(() => chain),
		limit: mock(() => Promise.resolve(mockLimitResponse)),
		update: mock(() => {
			mockUpdateCalled = true;
			return chain;
		}),
		set: mock((arg: unknown) => {
			mockSetArg = arg;
			return chain;
		}),
	};
	return chain;
};

const mockDb = createMockDbChain();
const mockGetDb = mock(() => mockDb);

// We need to mock getDb before importing the plan-tracker module
mock.module("@/db/instance", () => ({
	getDb: mockGetDb,
}));

// Mock eq function from drizzle-orm
mock.module("drizzle-orm", () => ({
	eq: mock((column: unknown, value: unknown) => ({ column, value })),
}));

// Now we can import the module we're testing
import { createPlanStepTool } from "@/agent/plan-tracker";

describe("Plan Tracker", () => {
	const testThreadId = "thread-123";

	beforeEach(() => {
		// Reset all mocks before each test
		mockLimitResponse = [];
		mockUpdateCalled = false;
		mockSetArg = null;
		mockGetDb.mockClear();
		mockDb.select.mockClear();
		mockDb.from.mockClear();
		mockDb.where.mockClear();
		mockDb.limit.mockClear();
		mockDb.update.mockClear();
		mockDb.set.mockClear();
	});

	afterEach(() => {
		// Clean up after each test
	});

	describe("createPlanStepTool", () => {
		test("returns an array with update_plan_step tool", () => {
			const tools = createPlanStepTool(testThreadId);
			expect(tools).toBeDefined();
			expect(tools.length).toBe(1);
			expect(tools[0].name).toBe("update_plan_step");
			expect(tools[0].description).toBeDefined();
			expect(tools[0].parameters).toBeDefined();
			expect(tools[0].execute).toBeDefined();
		});

		test("tool description mentions plan step tracking", () => {
			const tools = createPlanStepTool(testThreadId);
			const description = tools[0].description;

			expect(description).toContain("plan");
			expect(description).toContain("step");
		});
	});

	describe("updatePlanStep execution", () => {
		const createMockThread = (plan: ThreadPlan | null) => ({
			id: testThreadId,
			title: "Test Thread",
			plan,
		});

		const createMockPlan = (): ThreadPlan => ({
			steps: [
				{ id: "step-1", title: "First step", status: "pending" },
				{ id: "step-2", title: "Second step", status: "pending" },
				{ id: "step-3", title: "Third step", status: "pending" },
			],
			confidence: "high" as const,
		});

		// Helper to parse tool result
		const parseToolResult = (toolResult: { content: Array<{ type: string; text: string }>; isError?: boolean }) => {
			return JSON.parse(toolResult.content[0].text);
		};

		test("successfully updates step status when step exists", async () => {
			const mockPlan = createMockPlan();
			const mockThread = createMockThread(mockPlan);

			// Mock the database query to return our thread
			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-1",
				status: "running",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(true);
			expect(result.stepId).toBe("step-1");
			expect(result.status).toBe("running");
			expect(result.message).toBe("Step step-1 marked as running");

			// Verify database update was called
			expect(mockUpdateCalled).toBe(true);
			expect(mockSetArg).toBeDefined();
		});

		test("successfully updates step to completed status", async () => {
			const mockPlan = createMockPlan();
			const mockThread = createMockThread(mockPlan);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-2",
				status: "completed",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(true);
			expect(result.stepId).toBe("step-2");
			expect(result.status).toBe("completed");
		});

		test("successfully updates step to failed status", async () => {
			const mockPlan = createMockPlan();
			const mockThread = createMockThread(mockPlan);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-3",
				status: "failed",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(true);
			expect(result.stepId).toBe("step-3");
			expect(result.status).toBe("failed");
		});

		test("returns error when thread not found", async () => {
			// Mock database returning empty array (no thread found)
			mockLimitResponse = [];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-1",
				status: "running",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(false);
			expect(result.error).toContain("Thread thread-123 not found");
		});

		test("returns error when thread has no plan", async () => {
			const mockThread = createMockThread(null);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-1",
				status: "running",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(false);
			expect(result.error).toContain("Thread thread-123 has no plan");
		});

		test("returns error when stepId does not exist in plan", async () => {
			const mockPlan = createMockPlan();
			const mockThread = createMockThread(mockPlan);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-99",
				status: "running",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(false);
			expect(result.error).toContain("Step step-99 not found in plan");
			expect(result.error).toContain("available: step-1, step-2, step-3");
		});

		test("returns error for invalid status value", async () => {
			const mockPlan = createMockPlan();
			const mockThread = createMockThread(mockPlan);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-1",
				status: "invalid-status",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(false);
			expect(result.error).toContain("Invalid status 'invalid-status'");
			expect(result.error).toContain("pending, running, completed, failed");
		});

		test("handles database errors gracefully", async () => {
			// Mock database throwing an error - use a mock that rejects
			const failingChain = {
				select: mock(() => failingChain),
				from: mock(() => failingChain),
				where: mock(() => failingChain),
				limit: mock(() =>
					Promise.reject(new Error("Database connection failed")),
				),
			};
			mockGetDb.mockReturnValueOnce(failingChain as any);

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-1",
				status: "running",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(false);
			expect(result.error).toContain("Database connection failed");
		});

		test("handles plan with single step", async () => {
			const mockPlan: ThreadPlan = {
				steps: [{ id: "step-1", title: "Only step", status: "pending" }],
				confidence: "high",
			};
			const mockThread = createMockThread(mockPlan);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-1",
				status: "completed",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(true);
		});

		test("handles plan with many steps", async () => {
			const mockPlan: ThreadPlan = {
				steps: Array.from({ length: 10 }, (_, i) => ({
					id: `step-${i + 1}`,
					title: `Step ${i + 1}`,
					status: "pending" as const,
				})),
				confidence: "medium",
			};
			const mockThread = createMockThread(mockPlan);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-7",
				status: "running",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(true);
			expect(result.stepId).toBe("step-7");
		});

		test("handles step with description field", async () => {
			const mockPlan: ThreadPlan = {
				steps: [
					{
						id: "step-1",
						title: "Complex step",
						description: "This is a detailed description",
						status: "pending",
					},
				],
				confidence: "low",
			};
			const mockThread = createMockThread(mockPlan);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-1",
				status: "running",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(true);
		});

		test("handles plan with questions field", async () => {
			const mockPlan: ThreadPlan = {
				steps: [
					{ id: "step-1", title: "Step with questions", status: "pending" },
				],
				confidence: "low",
				questions: ["Question 1?", "Question 2?"],
			};
			const mockThread = createMockThread(mockPlan);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-1",
				status: "running",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(true);
		});

		test("preserves other step statuses when updating one step", async () => {
			const mockPlan = createMockPlan();
			// Set initial statuses
			mockPlan.steps[0].status = "completed";
			mockPlan.steps[1].status = "running";
			mockPlan.steps[2].status = "pending";

			const mockThread = createMockThread(mockPlan);

			mockLimitResponse = [mockThread];

			const tools = createPlanStepTool(testThreadId);
			const toolResult = await tools[0].execute("test-call-id", {
				stepId: "step-2",
				status: "completed",
			});
			const result = parseToolResult(toolResult);

			expect(result.success).toBe(true);

			// Verify other steps weren't affected (check the plan object that was passed to set())
			expect(mockSetArg).toBeDefined();
			const updatedPlan = (mockSetArg as { plan: ThreadPlan }).plan;
			expect(updatedPlan.steps[0].status).toBe("completed");
			expect(updatedPlan.steps[1].status).toBe("completed"); // The one we updated
			expect(updatedPlan.steps[2].status).toBe("pending");
		});
	});
});
