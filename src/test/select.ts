import { fireEvent } from '@testing-library/react';

/**
 * Test helpers for the shared Select, which is a native <select> for short lists and a searchable combobox
 * (button + listbox) when `searchable` is set or the list is long. Both work with the same calls.
 */

/** Chooses the option with this value (as fireEvent.change(select, { target: { value } }) does). */
export function chooseValue(field: HTMLElement, value: string) {
  if (field instanceof HTMLSelectElement) {
    fireEvent.change(field, { target: { value } });
    return;
  }
  const option = openOptions(field).find((o) => o.getAttribute('data-value') === value);
  if (!option) throw new Error(`No option with value "${value}" in ${field.getAttribute('aria-label') ?? field.id}`);
  fireEvent.click(option);
}

/** Chooses the option whose visible text is this label. */
export function chooseLabel(field: HTMLElement, label: string) {
  if (field instanceof HTMLSelectElement) {
    const o = [...field.options].find((x) => x.text === label);
    if (!o) throw new Error(`No option "${label}"`);
    fireEvent.change(field, { target: { value: o.value } });
    return;
  }
  const option = openOptions(field).find((o) => o.textContent?.trim() === label);
  if (!option) throw new Error(`No option "${label}"`);
  fireEvent.click(option);
}

/** The selected value (works for both kinds). */
export function valueOf(field: HTMLElement): string {
  return field instanceof HTMLSelectElement ? field.value : (field.getAttribute('data-value') ?? '');
}

/** The option texts (opens and closes the list for the combobox). */
export function optionLabels(field: HTMLElement): string[] {
  if (field instanceof HTMLSelectElement) return [...field.options].map((o) => o.text);
  const labels = openOptions(field).map((o) => o.textContent?.trim() ?? '');
  fireEvent.click(field); // close again
  return labels;
}

function openOptions(field: HTMLElement): HTMLElement[] {
  if (field.getAttribute('aria-expanded') !== 'true') fireEvent.click(field);
  const list = document.getElementById(field.getAttribute('aria-controls') ?? '');
  if (!list) throw new Error('The list did not open');
  return [...list.querySelectorAll<HTMLElement>('[role="option"]')];
}
