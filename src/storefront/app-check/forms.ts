/**
 * The forms of the restaurant's app that the backend asks a check for, each
 * under the name the backend knows it by.
 */
export const appForms = [
  "sign-up",
  "sign-in",
  "password-forgot",
  "guest-order",
  "guest-order-lookup",
] as const;

export type AppForm = (typeof appForms)[number];

export const isAppForm = (form: string): form is AppForm =>
  (appForms as readonly string[]).includes(form);

/** What the page tells the app that shows it. */
export type AppCheckAnswer =
  /** The person passed. The token is good for one try, on this form only. */
  | { type: "token"; form: AppForm; token: string }
  /** The token is no longer good, and the page is at work on the next one. */
  | { type: "waiting"; form: AppForm }
  /** The check could not load or was not passed. The page says so itself. */
  | { type: "failed"; form: AppForm }
  /** This restaurant has no check: the form can be sent without one. */
  | { type: "off"; form: AppForm };
