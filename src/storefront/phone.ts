import {
  type CountryCode,
  getExampleNumber,
  isSupportedCountry,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
} from "libphonenumber-js";
import examples from "libphonenumber-js/mobile/examples";

export type PhoneRead =
  { ok: true; number: string } | { ok: false; message: string };

/**
 * Reads a phone number the way a guest types it. A number without a country
 * code is read as one in the restaurant's own country; one that starts with +
 * is read as it stands, so a guest from abroad can order too. The number that
 * comes back is the full form the backend takes, such as +12125550123.
 * libphonenumber-js holds every country's rules: there are none of our own.
 */
export function readPhone(
  typed: string,
  country: string | undefined,
): PhoneRead {
  const text = typed.trim();
  if (!text) return { ok: false, message: "Enter a phone number." };
  const home =
    country && isSupportedCountry(country.toUpperCase())
      ? (country.toUpperCase() as CountryCode)
      : undefined;
  const abroad = text.startsWith("+");
  const read = parsePhoneNumberFromString(text, home);
  if (read?.isValid()) return { ok: true, number: read.number };

  const example = home && getExampleNumber(home, examples);
  const like =
    example && !abroad
      ? `, such as ${example.formatNational()}`
      : example
        ? `, such as ${example.formatInternational()}`
        : "";
  if (!home && !abroad)
    return {
      ok: false,
      message: "Start with + and your country code, such as +1 201 555 0123.",
    };
  const length = validatePhoneNumberLength(text, home);
  if (length === "TOO_SHORT")
    return {
      ok: false,
      message: `That number is too short. Enter the full number with its area code${like}.`,
    };
  if (length === "TOO_LONG")
    return {
      ok: false,
      message: `That number is too long. Enter the number on its own${like}.`,
    };
  return {
    ok: false,
    message: abroad
      ? `That is not a phone number we can read. Check the country code and the number${like}.`
      : `That is not a valid phone number. Check it${like}, or start with + and your country code.`,
  };
}

/** A saved number the way its owner types it here, which readPhone reads back. */
export function typedPhone(number: string, country: string) {
  const read = parsePhoneNumberFromString(number);
  if (!read) return number;
  return read.country === country.toUpperCase()
    ? read.formatNational()
    : read.formatInternational();
}

const said: Record<string, string> = {
  phone: "Enter a valid phone number.",
  email: "Enter a valid email address.",
  name: "Enter your name.",
  message: "Check your message: it may be too long or empty.",
  note: "Check your note: it may be too long.",
  specialInstructions: "Check your note: it may be too long.",
  tip: "Enter a tip amount, such as 5 or 5.50.",
  password: "That password was not accepted. Please choose another.",
};

/**
 * Plain words for a field the server refused. The server's own message is a
 * rule written for programmers, such as `must match "\+[1-9][0-9]{6,14}"`,
 * so it is never shown to a guest.
 */
export function fieldWords(field: string | undefined): string {
  const last = field?.split(".").pop() ?? "";
  return said[last] ?? "Please check what you entered here.";
}
