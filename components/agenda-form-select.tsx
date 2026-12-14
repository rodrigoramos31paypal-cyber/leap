"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type AgendaSelectOption = { value: string; label: string; disabled?: boolean };

/** An in-document picker: iOS never opens its transient black native select layer. */
export function AgendaFormSelect({
  label, options, value, defaultValue = "", name, id, disabled = false, onChange,
}: {
  label: string;
  options: AgendaSelectOption[];
  value?: string;
  defaultValue?: string;
  name?: string;
  id?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
}) {
  const generated = useId();
  const controlId = id ?? generated;
  const listId = controlId + "-options";
  const [stored, setStored] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const selected = value ?? stored;
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionNodes = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedLabel = options.find(option => option.value === selected)?.label ?? selected;

  useEffect(() => {
    if (!open) return;
    const index = Math.max(0, options.findIndex(option => option.value === selected && !option.disabled));
    optionNodes.current[index]?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, options, selected]);

  function move(index: number, direction: number) {
    for (let count = 0; count < options.length; count++) {
      index = (index + direction + options.length) % options.length;
      if (!options[index].disabled) { optionNodes.current[index]?.focus(); return; }
    }
  }

  return <div ref={root} className="min-w-0" onKeyDown={event => {
    if (event.key === "Escape" && open) {
      event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus({ preventScroll: true });
    }
  }} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
  }}>
    <label htmlFor={controlId} className="mb-1 block text-xs">{label}</label>
    {name && <input type="hidden" name={name} value={selected} disabled={disabled} />}
    <button ref={trigger} id={controlId} type="button" role="combobox" aria-label={label}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
      disabled={disabled} onClick={() => setOpen(current => !current)}
      onKeyDown={event => {
        if (["ArrowDown", "ArrowUp"].includes(event.key)) { event.preventDefault(); setOpen(true); }
      }}
      className="input flex min-h-11 w-full items-center justify-between gap-2 text-left text-base disabled:opacity-50">
      <span className="min-w-0 truncate">{selectedLabel || "Escolhe uma opção"}</span><ChevronDown size={16} aria-hidden="true" className="shrink-0" />
    </button>
    {open && <div id={listId} role="listbox" aria-label={label} className="mt-1 max-h-56 overflow-y-auto overscroll-contain rounded-lg border border-ink-900/15 bg-white p-1 text-ink-900 shadow-sm dark:border-white/15 dark:bg-ink-800 dark:text-bone-50">
      {options.map((option, index) => <button key={option.value} ref={node => { optionNodes.current[index] = node; }}
        type="button" role="option" tabIndex={-1} aria-selected={selected === option.value} disabled={option.disabled}
        onKeyDown={event => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); move(index, event.key === "ArrowDown" ? 1 : -1); }
          if (event.key === "Home" || event.key === "End") { event.preventDefault(); move(event.key === "Home" ? options.length - 1 : 0, event.key === "Home" ? 1 : -1); }
        }} onClick={() => { setStored(option.value); onChange?.(option.value); setOpen(false); trigger.current?.focus({ preventScroll: true }); }}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-ink-900/5 focus:bg-gold-500/15 focus:outline-none disabled:opacity-50 dark:hover:bg-white/10">
        <span>{option.label}</span>{selected === option.value && <Check size={16} className="shrink-0 text-gold-700 dark:text-gold-300" aria-hidden="true" />}
      </button>)}
    </div>}
  </div>;
}
