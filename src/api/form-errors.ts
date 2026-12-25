import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";
import type { ApiProblem } from "./http";

/**
 * Puts the backend's field errors on the form's own inputs. The backend's
 * `field` is the request's property path, such as `guest.phone`.
 */
export function applyFieldErrors<T extends FieldValues>(
  error: ApiProblem,
  setError: UseFormSetError<T>,
) {
  for (const { field, message } of error.errors)
    if (field) setError(field as FieldPath<T>, { type: "server", message });
}
