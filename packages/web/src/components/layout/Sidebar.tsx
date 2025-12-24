import { Link, useParams } from "@tanstack/react-router";
import {
  formatDistanceToNow,
  isThisWeek,
  isToday,
  isYesterday,
} from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  Edit2,
  MessageSquare,
  MoreVertical,
  PlusIcon,
  Search,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { type Thread, useThreads } from "@/hooks/useThreads";
import { clientConfig } from "@/lib/config";
import { cn } from "@/lib/utils";

interface GroupedThreads {
  today: Thread[];
  yesterday: Thread[];
  thisWeek: Thread[];
  older: Thread[];
}

function groupThreadsByDate(threads: Thread[]): GroupedThreads {
  const grouped: GroupedThreads = {
    today: [],
    yesterday: [],
    thisWeek: [],
    older: [],
  };

  for (const thread of threads) {
    if (isToday(thread.updatedAt)) {
      grouped.today.push(thread);
    } else if (isYesterday(thread.updatedAt)) {
      grouped.yesterday.push(thread);
    } else if (isThisWeek(thread.updatedAt, { weekStartsOn: 1 })) {
      grouped.thisWeek.push(thread);
    } else {
      grouped.older.push(thread);
    }
  }

  return grouped;
}

export function Sidebar() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const handleNewThread = useCallback(async () => {
    if (isCreating) return;

    setIsCreating(true);
    try {
      // Send empty message.send command to create a new thread
      const res = await fetch(
        `${clientConfig.hubUrl}/clients/${clientConfig.clientId}/commands`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "message.send",
            content: "", // Empty content just creates thread
          }),
        },
      );

      if (!res.ok) {
        throw new Error(`Failed to create thread: ${res.status}`);
      }

      // The hub will sync the new thread via LiveStore.
      // We could optionally navigate to the new thread by listening
      // for the event, but for now we'll let the user click on it.
    } catch (error) {
      console.error("Failed to create thread:", error);
    } finally {
      setIsCreating(false);
    }
  }, [isCreating]);

  return (
    <aside
      className={cn(
        "border-r bg-sidebar transition-all duration-300 flex flex-col",
        isCollapsed ? "w-16" : "w-64",
      )}
    >
      {/* Header */}
      <div
        className={cn(
          "p-4 flex items-center gap-2",
          isCollapsed && "justify-center",
        )}
      >
        {!isCollapsed && (
          <Button
            className="flex-1"
            onClick={handleNewThread}
            disabled={isCreating}
          >
            <PlusIcon className="w-4 h-4 mr-2" />
            {isCreating ? "Creating..." : "New Thread"}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="flex-shrink-0"
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </Button>
      </div>

      {/* Collapsed state - show icon button */}
      {isCollapsed && (
        <div className="px-2 pb-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={handleNewThread}
            disabled={isCreating}
            className="w-full"
          >
            <PlusIcon className="w-4 h-4" />
          </Button>
        </div>
      )}

      {/* Search */}
      {!isCollapsed && (
        <div className="px-4 pb-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search threads..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      )}

      {/* Thread List */}
      <ScrollArea className="flex-1">
        <nav className={cn("space-y-1", isCollapsed ? "px-2" : "px-4 pb-4")}>
          <ThreadList searchQuery={searchQuery} isCollapsed={isCollapsed} />
        </nav>
      </ScrollArea>
    </aside>
  );
}

interface ThreadListProps {
  searchQuery: string;
  isCollapsed: boolean;
}

function ThreadList({ searchQuery, isCollapsed }: ThreadListProps) {
  const threads = useThreads();
  const { threadId: activeThreadId } = useParams({ strict: false });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Filter threads based on search query
  const filteredThreads = useMemo(() => {
    if (!searchQuery.trim()) return threads;
    const query = searchQuery.toLowerCase();
    return threads.filter(
      (thread) =>
        thread.title?.toLowerCase().includes(query) ||
        thread.id.toLowerCase().includes(query),
    );
  }, [threads, searchQuery]);

  // Group filtered threads by date
  const groupedThreads = useMemo(
    () => groupThreadsByDate(filteredThreads),
    [filteredThreads],
  );

  // Flatten threads for keyboard navigation
  const flatThreads = useMemo(
    () => [
      ...groupedThreads.today,
      ...groupedThreads.yesterday,
      ...groupedThreads.thisWeek,
      ...groupedThreads.older,
    ],
    [groupedThreads],
  );

  // Keyboard navigation (j/k)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle if no input is focused
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }

      if (e.key === "j") {
        e.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, flatThreads.length - 1));
      } else if (e.key === "k") {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === "Enter" && flatThreads[selectedIndex]) {
        e.preventDefault();
        // Navigate to selected thread
        const thread = flatThreads[selectedIndex];
        window.location.href = `/threads/${thread.id}`;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [flatThreads, selectedIndex]);

  // Update selected index if active thread changes
  useEffect(() => {
    if (activeThreadId) {
      const index = flatThreads.findIndex((t) => t.id === activeThreadId);
      if (index !== -1) {
        setSelectedIndex(index);
      }
    }
  }, [activeThreadId, flatThreads]);

  if (filteredThreads.length === 0) {
    if (isCollapsed) {
      return null;
    }
    return (
      <p className="text-sm text-muted-foreground px-3 py-2">
        {searchQuery
          ? "No matching threads."
          : "No threads yet. Create one to get started."}
      </p>
    );
  }

  return (
    <div ref={listRef} className="space-y-6">
      {groupedThreads.today.length > 0 && (
        <ThreadGroup
          title="Today"
          threads={groupedThreads.today}
          isCollapsed={isCollapsed}
          activeThreadId={activeThreadId}
          selectedIndex={selectedIndex}
          flatThreads={flatThreads}
        />
      )}
      {groupedThreads.yesterday.length > 0 && (
        <ThreadGroup
          title="Yesterday"
          threads={groupedThreads.yesterday}
          isCollapsed={isCollapsed}
          activeThreadId={activeThreadId}
          selectedIndex={selectedIndex}
          flatThreads={flatThreads}
        />
      )}
      {groupedThreads.thisWeek.length > 0 && (
        <ThreadGroup
          title="This Week"
          threads={groupedThreads.thisWeek}
          isCollapsed={isCollapsed}
          activeThreadId={activeThreadId}
          selectedIndex={selectedIndex}
          flatThreads={flatThreads}
        />
      )}
      {groupedThreads.older.length > 0 && (
        <ThreadGroup
          title="Older"
          threads={groupedThreads.older}
          isCollapsed={isCollapsed}
          activeThreadId={activeThreadId}
          selectedIndex={selectedIndex}
          flatThreads={flatThreads}
        />
      )}
    </div>
  );
}

interface ThreadGroupProps {
  title: string;
  threads: Thread[];
  isCollapsed: boolean;
  activeThreadId?: string;
  selectedIndex: number;
  flatThreads: Thread[];
}

function ThreadGroup({
  title,
  threads,
  isCollapsed,
  activeThreadId,
  selectedIndex,
  flatThreads,
}: ThreadGroupProps) {
  if (isCollapsed) {
    // In collapsed mode, show only icons
    return (
      <>
        {threads.map((thread) => {
          const isActive = activeThreadId === thread.id;
          const isSelected = flatThreads[selectedIndex]?.id === thread.id;
          return (
            <Link
              key={thread.id}
              to="/threads/$threadId"
              params={{ threadId: thread.id }}
              className={cn(
                "flex items-center justify-center p-2 rounded-md transition-colors relative group",
                "hover:bg-sidebar-accent",
                isActive && "bg-sidebar-accent",
                isSelected && "ring-2 ring-sidebar-ring",
              )}
            >
              {isActive && (
                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-primary rounded-r-full" />
              )}
              <MessageSquare className="w-4 h-4 flex-shrink-0" />
            </Link>
          );
        })}
      </>
    );
  }

  return (
    <div className="space-y-1">
      <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-3 pb-2">
        {title}
      </h3>
      {threads.map((thread) => {
        const isActive = activeThreadId === thread.id;
        const isSelected = flatThreads[selectedIndex]?.id === thread.id;
        return (
          <ThreadItem
            key={thread.id}
            thread={thread}
            isActive={isActive}
            isSelected={isSelected}
          />
        );
      })}
    </div>
  );
}

interface ThreadItemProps {
  thread: Thread;
  isActive: boolean;
  isSelected: boolean;
}

function ThreadItem({ thread, isActive, isSelected }: ThreadItemProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [newTitle, setNewTitle] = useState(thread.title || "");

  const handleRename = useCallback(async () => {
    // TODO: Implement rename via hub command
    console.log("Rename thread:", thread.id, newTitle);
    setIsRenaming(false);
  }, [thread.id, newTitle]);

  const handleDelete = useCallback(async () => {
    // TODO: Implement delete via hub command
    console.log("Delete thread:", thread.id);
  }, [thread.id]);

  return (
    <div
      className={cn(
        "group flex items-center gap-2 px-3 py-2 rounded-md transition-all relative",
        "hover:bg-sidebar-accent",
        isActive && "bg-sidebar-accent",
        isSelected && "ring-2 ring-sidebar-ring",
      )}
    >
      {isActive && (
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-primary rounded-r-full" />
      )}
      <Link
        to="/threads/$threadId"
        params={{ threadId: thread.id }}
        className="flex items-center gap-2 flex-1 min-w-0"
      >
        <MessageSquare className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
        <div className="flex-1 min-w-0">
          {isRenaming ? (
            <Input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onBlur={handleRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleRename();
                if (e.key === "Escape") setIsRenaming(false);
              }}
              className="h-6 text-sm"
              autoFocus
            />
          ) : (
            <>
              <div className="truncate text-sm font-medium">
                {thread.title || "Untitled"}
              </div>
              <div className="text-xs text-muted-foreground">
                {formatDistanceToNow(thread.updatedAt, { addSuffix: true })}
              </div>
            </>
          )}
        </div>
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
          >
            <MoreVertical className="w-3 h-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setIsRenaming(true)}>
            <Edit2 className="w-4 h-4 mr-2" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleDelete} className="text-destructive">
            <Trash2 className="w-4 h-4 mr-2" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
