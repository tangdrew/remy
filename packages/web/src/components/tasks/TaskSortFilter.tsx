import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Filter,
  Check,
  Calendar,
  Clock,
  Flag,
  Tag,
  X,
  GripVertical,
} from "lucide-react";

export type SortField = "due_at" | "created_at" | "completed_at" | "priority" | "title" | "sort_order";
export type SortDirection = "asc" | "desc";
export type FilterField = "priority" | "tags" | "has_due_date";

export interface SortOption {
  field: SortField;
  direction: SortDirection;
}

export interface FilterOption {
  field: FilterField;
  value: string | number | boolean;
}

export interface TaskSortFilterProps {
  sort: SortOption[];
  onSortChange: (sort: SortOption[]) => void;
  filters?: FilterOption[];
  onFiltersChange?: (filters: FilterOption[]) => void;
  availableTags?: string[];
  showFilters?: boolean;
  className?: string;
}

const sortFieldLabels: Record<SortField, string> = {
  sort_order: "Manual",
  due_at: "Due date",
  created_at: "Created",
  completed_at: "Completed",
  priority: "Priority",
  title: "Title",
};

const sortFieldIcons: Record<SortField, React.ReactNode> = {
  sort_order: <GripVertical className="w-3.5 h-3.5" />,
  due_at: <Calendar className="w-3.5 h-3.5" />,
  created_at: <Clock className="w-3.5 h-3.5" />,
  completed_at: <Check className="w-3.5 h-3.5" />,
  priority: <Flag className="w-3.5 h-3.5" />,
  title: <span className="w-3.5 h-3.5 text-[10px] font-semibold">Az</span>,
};

const priorityLabels: Record<number, string> = {
  0: "None",
  1: "Low",
  2: "Medium",
  3: "High",
};

export function TaskSortFilter({
  sort,
  onSortChange,
  filters = [],
  onFiltersChange,
  availableTags = [],
  showFilters = true,
  className,
}: TaskSortFilterProps) {
  const [sortOpen, setSortOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  const currentSort = sort[0];
  const hasActiveFilters = filters.length > 0;

  const handleSortSelect = (field: SortField) => {
    const existingSort = sort.find((s) => s.field === field);
    if (existingSort) {
      // Toggle direction if same field
      onSortChange([
        { field, direction: existingSort.direction === "asc" ? "desc" : "asc" },
        ...sort.filter((s) => s.field !== field),
      ]);
    } else {
      // Add new sort at beginning with sensible default direction
      const defaultDirection: SortDirection = 
        field === "priority" ? "desc" : 
        field === "title" ? "asc" : 
        field === "due_at" ? "asc" :
        field === "sort_order" ? "asc" :
        "desc";
      onSortChange([{ field, direction: defaultDirection }, ...sort.slice(0, 1)]);
    }
  };

  const handleFilterToggle = (field: FilterField, value: string | number | boolean) => {
    if (!onFiltersChange) return;
    
    const existingIndex = filters.findIndex(
      (f) => f.field === field && f.value === value
    );
    
    if (existingIndex >= 0) {
      onFiltersChange(filters.filter((_, i) => i !== existingIndex));
    } else {
      onFiltersChange([...filters, { field, value }]);
    }
  };

  const clearFilters = () => {
    onFiltersChange?.([]);
  };

  const isFilterActive = (field: FilterField, value: string | number | boolean) => {
    return filters.some((f) => f.field === field && f.value === value);
  };

  return (
    <div className={cn("flex items-center gap-1", className)}>
      {/* Sort Popover */}
      <Popover open={sortOpen} onOpenChange={setSortOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs",
              "text-muted-foreground hover:text-foreground hover:bg-accent/50",
              "transition-colors duration-150 select-none",
              sortOpen && "bg-accent/50 text-foreground"
            )}
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{sortFieldLabels[currentSort?.field] || "Sort"}</span>
            {currentSort && (
              currentSort.direction === "asc" ? 
                <ArrowUp className="w-3 h-3 opacity-60" /> : 
                <ArrowDown className="w-3 h-3 opacity-60" />
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent 
          align="start" 
          className="w-44 p-1.5"
          sideOffset={8}
        >
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium px-2 py-1.5">
            Sort by
          </div>
          {(Object.keys(sortFieldLabels) as SortField[]).map((field) => {
            const isActive = currentSort?.field === field;
            const activeDirection = sort.find((s) => s.field === field)?.direction;
            
            return (
              <button
                type="button"
                key={field}
                onClick={() => handleSortSelect(field)}
                className={cn(
                  "w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm",
                  "hover:bg-accent/60 transition-colors duration-100",
                  isActive && "bg-accent/40 text-foreground"
                )}
              >
                <span className="text-muted-foreground">{sortFieldIcons[field]}</span>
                <span className="flex-1 text-left">{sortFieldLabels[field]}</span>
                {activeDirection && (
                  <span className="text-muted-foreground">
                    {activeDirection === "asc" ? 
                      <ArrowUp className="w-3 h-3" /> : 
                      <ArrowDown className="w-3 h-3" />
                    }
                  </span>
                )}
              </button>
            );
          })}
        </PopoverContent>
      </Popover>

      {/* Filter Popover */}
      {showFilters && onFiltersChange && (
        <Popover open={filterOpen} onOpenChange={setFilterOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs",
                "text-muted-foreground hover:text-foreground hover:bg-accent/50",
                "transition-colors duration-150 select-none",
                (filterOpen || hasActiveFilters) && "bg-accent/50 text-foreground"
              )}
            >
              <Filter className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Filter</span>
              {hasActiveFilters && (
                <span className="flex items-center justify-center w-4 h-4 rounded-full bg-primary/20 text-primary text-[10px] font-medium">
                  {filters.length}
                </span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent 
            align="start" 
            className="w-52 p-1.5"
            sideOffset={8}
          >
            {/* Priority Filter */}
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium px-2 py-1.5">
              Priority
            </div>
            <div className="flex flex-wrap gap-1 px-2 pb-2">
              {[3, 2, 1].map((priority) => (
                <button
                  type="button"
                  key={priority}
                  onClick={() => handleFilterToggle("priority", priority)}
                  className={cn(
                    "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs",
                    "border transition-colors duration-100",
                    isFilterActive("priority", priority)
                      ? priority === 3
                        ? "bg-red-500/20 border-red-500/40 text-red-600 dark:text-red-400"
                        : priority === 2
                        ? "bg-yellow-500/20 border-yellow-500/40 text-yellow-600 dark:text-yellow-400"
                        : "bg-blue-500/20 border-blue-500/40 text-blue-600 dark:text-blue-400"
                      : "border-border hover:bg-accent/50"
                  )}
                >
                  {priorityLabels[priority]}
                  {isFilterActive("priority", priority) && (
                    <Check className="w-2.5 h-2.5" />
                  )}
                </button>
              ))}
            </div>

            {/* Due Date Filter */}
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium px-2 py-1.5">
              Due Date
            </div>
            <div className="flex flex-wrap gap-1 px-2 pb-2">
              <button
                type="button"
                onClick={() => handleFilterToggle("has_due_date", true)}
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs",
                  "border transition-colors duration-100",
                  isFilterActive("has_due_date", true)
                    ? "bg-primary/20 border-primary/40 text-primary"
                    : "border-border hover:bg-accent/50"
                )}
              >
                Has date
                {isFilterActive("has_due_date", true) && (
                  <Check className="w-2.5 h-2.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => handleFilterToggle("has_due_date", false)}
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs",
                  "border transition-colors duration-100",
                  isFilterActive("has_due_date", false)
                    ? "bg-primary/20 border-primary/40 text-primary"
                    : "border-border hover:bg-accent/50"
                )}
              >
                No date
                {isFilterActive("has_due_date", false) && (
                  <Check className="w-2.5 h-2.5" />
                )}
              </button>
            </div>

            {/* Tags Filter */}
            {availableTags.length > 0 && (
              <>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium px-2 py-1.5">
                  Tags
                </div>
                <div className="flex flex-wrap gap-1 px-2 pb-2 max-h-24 overflow-y-auto">
                  {availableTags.slice(0, 10).map((tag) => (
                    <button
                      type="button"
                      key={tag}
                      onClick={() => handleFilterToggle("tags", tag)}
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs",
                        "border transition-colors duration-100",
                        isFilterActive("tags", tag)
                          ? "bg-primary/20 border-primary/40 text-primary"
                          : "border-border hover:bg-accent/50"
                      )}
                    >
                      <Tag className="w-2.5 h-2.5" />
                      {tag}
                      {isFilterActive("tags", tag) && (
                        <Check className="w-2.5 h-2.5" />
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}

            {/* Clear Filters */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 mt-1 rounded text-xs text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors"
              >
                <X className="w-3 h-3" />
                Clear all filters
              </button>
            )}
          </PopoverContent>
        </Popover>
      )}

      {/* Active filter pills (shown inline on desktop) */}
      {hasActiveFilters && (
        <div className="hidden md:flex items-center gap-1 ml-1">
          {filters.slice(0, 3).map((filter, index) => (
            <button
              type="button"
              key={`${filter.field}-${filter.value}-${index}`}
              onClick={() => handleFilterToggle(filter.field, filter.value)}
              className={cn(
                "inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px]",
                "bg-accent/60 text-muted-foreground hover:bg-accent hover:text-foreground",
                "transition-colors duration-100"
              )}
            >
              {filter.field === "priority" && `P${filter.value}`}
              {filter.field === "has_due_date" && (filter.value ? "Has date" : "No date")}
              {filter.field === "tags" && filter.value}
              <X className="w-2.5 h-2.5" />
            </button>
          ))}
          {filters.length > 3 && (
            <span className="text-[10px] text-muted-foreground">
              +{filters.length - 3}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
