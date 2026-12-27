"use client";

import { useState } from "react";
import type { AdminLocation } from "@/api/generated/model";
import { ApiProblem } from "@/api/http";
import { EditConflict } from "@/components/admin/edit-conflict";
import { Notice } from "@/components/admin/notice";
import { isEditConflict, problemText } from "../../problems";
import { locationProblem } from "./location-rules";

/** What every card of a location is given. */
export type Shared = {
  /** The version to send back with a change. */
  etag: string | undefined;
  /** Takes the backend's answer to a change as the newest copy. */
  apply: (response: {
    data: AdminLocation;
    status: 200;
    headers: Headers;
  }) => void;
  /** Reads the newest copy, for a save that was refused as out of date. */
  refresh: () => Promise<unknown>;
};

/** A refusal already shown on the form's own fields. */
export class OnTheFields extends Error {}

/**
 * One card's save: busy, saved, refused, or out of date. A save that is out
 * of date keeps what was typed; loading the newer version only takes its
 * version, so the next save goes through.
 */
export function useSave(refresh: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<unknown>();

  /** Runs a save. Answers true when it went through. */
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setSaved(false);
    setFailure(undefined);
    try {
      await action();
      setConflict(false);
      setSaved(true);
      return true;
    } catch (error) {
      if (isEditConflict(error)) setConflict(true);
      else if (!(error instanceof OnTheFields)) setFailure(error);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const notices = (
    <>
      {conflict ? (
        <EditConflict
          loading={loading}
          onLoadNewer={async () => {
            setLoading(true);
            try {
              await refresh();
              setConflict(false);
            } catch (error) {
              setFailure(error);
            } finally {
              setLoading(false);
            }
          }}
        />
      ) : null}
      {failure ? <Refusal title="Not saved" error={failure} /> : null}
    </>
  );
  return {
    busy,
    saved,
    conflict,
    failure,
    run,
    notices,
    touched: () => setSaved(false),
    fail: setFailure,
  };
}

/** A refusal in plain words, with this screen's own for the ones it knows. */
export function Refusal({ title, error }: { title: string; error: unknown }) {
  return (
    <Notice
      title={title}
      requestId={error instanceof ApiProblem ? error.requestId : undefined}
    >
      <p>{locationProblem(error) ?? problemText(error)}</p>
    </Notice>
  );
}
