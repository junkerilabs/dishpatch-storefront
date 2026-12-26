// Address suggestions from Google Maps, for a restaurant whose settings hold
// a browser key. Without a key nothing here runs and the plain fields stay.
// Only the two calls below are used, so their shapes are written out here
// and no package is needed.

type AddressComponent = {
  longText?: string | null;
  shortText?: string | null;
  types: string[];
};
type Place = {
  addressComponents?: AddressComponent[];
  fetchFields(options: { fields: string[] }): Promise<unknown>;
};
type Prediction = { text: { text: string }; toPlace(): Place };
type PlacesLibrary = {
  AutocompleteSessionToken: new () => object;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(request: {
      input: string;
      sessionToken: object;
      includedRegionCodes?: string[];
      includedPrimaryTypes?: string[];
    }): Promise<{ suggestions: { placePrediction: Prediction | null }[] }>;
  };
};
type GoogleMaps = { importLibrary(name: "places"): Promise<PlacesLibrary> };
declare global {
  interface Window {
    google?: { maps?: GoogleMaps };
  }
}

export type Suggestion = { id: string; text: string; place: () => Place };
export type SuggestedAddress = {
  line1: string;
  city: string;
  region: string;
  postalCode: string;
};

let loading: Promise<PlacesLibrary> | undefined;

/** Loads Google's script once per page, when the first suggestion is needed. */
function places(key: string): Promise<PlacesLibrary> {
  loading ??= new Promise<GoogleMaps>((resolve, reject) => {
    const ready = () => {
      const maps = window.google?.maps;
      if (maps?.importLibrary) resolve(maps);
      else reject(new Error("Google Maps did not start."));
    };
    if (window.google?.maps?.importLibrary) return ready();
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&libraries=places&v=weekly`;
    script.async = true;
    script.onload = ready;
    script.onerror = () =>
      reject(new Error("Google Maps could not be loaded."));
    document.head.append(script);
  })
    .then((maps) => maps.importLibrary("places"))
    .catch((error) => {
      // The next keystroke may try again, for instance after a lost connection.
      loading = undefined;
      throw error;
    });
  return loading;
}

/** One guest's typing counts as one request to Google until an address is picked. */
export type SuggestSession = { token?: object };

/**
 * Addresses that start the way the guest typed, in the restaurant's country.
 * Any failure gives an empty list: the guest types the address in full.
 */
export async function suggestAddresses(
  key: string,
  typed: string,
  countryCode: string | undefined,
  session: SuggestSession,
): Promise<Suggestion[]> {
  try {
    const library = await places(key);
    session.token ??= new library.AutocompleteSessionToken();
    const { suggestions } =
      await library.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: typed,
        sessionToken: session.token,
        includedPrimaryTypes: ["street_address", "premise", "subpremise"],
        ...(countryCode ? { includedRegionCodes: [countryCode] } : {}),
      });
    return suggestions.flatMap(({ placePrediction }, index) =>
      placePrediction
        ? [
            {
              id: `${index}`,
              text: placePrediction.text.text,
              place: () => placePrediction.toPlace(),
            },
          ]
        : [],
    );
  } catch {
    return [];
  }
}

/** The parts of the address the guest picked, or nothing if they cannot be read. */
export async function readSuggestion(
  suggestion: Suggestion,
  session: SuggestSession,
): Promise<SuggestedAddress | undefined> {
  try {
    const place = suggestion.place();
    await place.fetchFields({ fields: ["addressComponents"] });
    // Picking an address ends the session, as Google counts it.
    session.token = undefined;
    return addressFrom(place.addressComponents ?? []);
  } catch {
    return undefined;
  }
}

/** Google's parts, put in the fields the backend takes. */
export function addressFrom(
  parts: AddressComponent[],
): SuggestedAddress | undefined {
  const part = (type: string, short = false) => {
    const found = parts.find((one) => one.types.includes(type));
    return ((short ? found?.shortText : found?.longText) ?? "").trim();
  };
  const street = [part("street_number"), part("route")]
    .filter(Boolean)
    .join(" ");
  const address = {
    line1: street || part("premise"),
    city:
      part("locality") ||
      part("postal_town") ||
      part("sublocality_level_1") ||
      part("administrative_area_level_2"),
    region: part("administrative_area_level_1", true),
    postalCode: part("postal_code"),
  };
  return address.line1 && address.city && address.region && address.postalCode
    ? address
    : undefined;
}
