/**
 * Agent Skills Loader
 *
 * Discovers and loads Agent Skills from the `.agents/skills/` directory.
 * Compatible with the Agent Skills ecosystem (npx skills add, skills.sh, etc.).
 *
 * Skills are loaded per-run from SKILL.md files with YAML frontmatter.
 */

import { resolve, basename, dirname } from "node:path";

export interface AgentSkill {
	name: string;
	description: string;
	instructions: string;
	path: string;
}

/**
 * Parse YAML frontmatter from a markdown string.
 * Returns { data, body } where data is the parsed frontmatter
 * and body is the markdown content after the frontmatter.
 */
function parseFrontmatter(content: string): {
	data: Record<string, string>;
	body: string;
} {
	const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
	if (!match) {
		return { data: {}, body: content };
	}

	const frontmatterStr = match[1] ?? "";
	const body = match[2] ?? "";

	// Simple YAML key-value parser (handles `key: value` lines)
	const data: Record<string, string> = {};
	for (const line of frontmatterStr.split("\n")) {
		const kvMatch = line.match(/^(\w+):\s*(.+)$/);
		if (kvMatch && kvMatch[1] && kvMatch[2]) {
			data[kvMatch[1]] = kvMatch[2].trim();
		}
	}

	return { data, body };
}

/**
 * Get the project root directory.
 * Uses PROJECT_ROOT env var if set, otherwise process.cwd().
 */
function getProjectRoot(): string {
	return process.env.PROJECT_ROOT || process.cwd();
}

/**
 * Load all Agent Skills from the project's .agents/skills/ directory.
 *
 * Scans for .agents/skills/\*\/SKILL.md files, parses frontmatter
 * for name/description, and extracts the markdown body as instructions.
 */
export async function loadProjectSkills(
	projectRoot?: string,
): Promise<AgentSkill[]> {
	const root = projectRoot || getProjectRoot();
	const skillsDir = resolve(root, ".agents", "skills");

	const skills: AgentSkill[] = [];

	try {
		const glob = new Bun.Glob("*/SKILL.md");
		for await (const path of glob.scan({ cwd: skillsDir })) {
			const fullPath = resolve(skillsDir, path);
			const skillDir = basename(dirname(fullPath));

			try {
				const file = Bun.file(fullPath);
				const content = await file.text();
				const { data, body } = parseFrontmatter(content);

				skills.push({
					name: data.name || skillDir,
					description: data.description || "",
					instructions: body.trim(),
					path: fullPath,
				});

				console.log(`[skills] Loaded skill: ${data.name || skillDir}`);
			} catch (err) {
				console.warn(
					`[skills] Failed to load skill from ${fullPath}:`,
					err,
				);
			}
		}
	} catch {
		// .agents/skills/ directory doesn't exist — that's fine
	}

	return skills;
}

/**
 * Format loaded skills into a system prompt section.
 * Returns empty string if no skills are loaded.
 */
export function formatSkillsForPrompt(skills: AgentSkill[]): string {
	if (skills.length === 0) return "";

	const sections = skills.map((skill) => {
		const header = `### ${skill.name}`;
		const desc = skill.description ? `${skill.description}\n` : "";
		return `${header}\n${desc}\n${skill.instructions}`;
	});

	return `\n\n## Agent Skills\n\nThe following skills are available. Use them when relevant to the task.\n\n${sections.join("\n\n")}`;
}
