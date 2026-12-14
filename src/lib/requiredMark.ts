/**
 * Mandatory-field marker: a red "*" after the label, drawn with CSS so the label text (and every
 * getByLabelText / accessible name in tests) stays the plain label. Fields with `required` also get
 * aria-required; the browser's own `required` bubble is not used, so each form keeps its own messages.
 */
export const REQUIRED_MARK = "after:ml-0.5 after:font-semibold after:text-red-600 after:content-['*']";
