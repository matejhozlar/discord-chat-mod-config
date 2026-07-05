import { useMemo, useRef, useState, type ReactElement } from "react";
import {
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
} from "@createrington/ui";
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";

export interface ComboboxOption {
  value: string;
  label: string;
}

export interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  id?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  invalid?: boolean;
}

/**
 * Minimal searchable combobox (Popover + filter input + listbox), enough for
 * the 138-locale selector without pulling in cmdk. Filters on substring,
 * supports arrow-key navigation and Enter to pick.
 */
export function Combobox({
  options,
  value,
  onValueChange,
  id,
  placeholder = "Select",
  searchPlaceholder = "Search",
  emptyText = "No matches",
  invalid,
}: ComboboxProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === "") return options;
    return options.filter(
      (option) =>
        option.value.toLowerCase().includes(needle) ||
        option.label.toLowerCase().includes(needle),
    );
  }, [options, query]);

  const selected = options.find((option) => option.value === value);

  function pick(option: ComboboxOption): void {
    onValueChange(option.value);
    setOpen(false);
  }

  function openChanged(next: boolean): void {
    setOpen(next);
    if (next) {
      setQuery("");
      setActiveIndex(0);
    }
  }

  function moveActive(delta: number): void {
    if (filtered.length === 0) return;
    const next = Math.min(
      Math.max(activeIndex + delta, 0),
      filtered.length - 1,
    );
    setActiveIndex(next);
    listRef.current
      ?.querySelector(`[data-index="${next}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }

  return (
    <Popover open={open} onOpenChange={openChanged}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          className="w-full justify-between font-normal sm:w-72"
        >
          <span className={cn(!selected && "text-muted-foreground")}>
            {selected?.label ?? placeholder}
          </span>
          <ChevronsUpDownIcon
            aria-hidden="true"
            className="size-4 shrink-0 opacity-50"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <Input
          value={query}
          onChange={(event): void => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(event): void => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              moveActive(1);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              moveActive(-1);
            } else if (event.key === "Enter") {
              event.preventDefault();
              const active = filtered[activeIndex];
              if (active) pick(active);
            }
          }}
          placeholder={searchPlaceholder}
          autoFocus
          spellCheck={false}
          className="mb-2"
        />
        <ul
          ref={listRef}
          role="listbox"
          aria-label={placeholder}
          className="max-h-64 overflow-y-auto"
        >
          {filtered.length === 0 && (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">
              {emptyText}
            </li>
          )}
          {filtered.map((option, index) => (
            <li
              key={option.value}
              role="option"
              aria-selected={option.value === value}
            >
              <button
                type="button"
                data-index={index}
                onClick={(): void => pick(option)}
                onMouseMove={(): void => setActiveIndex(index)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm",
                  index === activeIndex && "bg-accent text-accent-foreground",
                )}
              >
                <CheckIcon
                  aria-hidden="true"
                  className={cn(
                    "size-4 shrink-0",
                    option.value === value ? "opacity-100" : "opacity-0",
                  )}
                />
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
