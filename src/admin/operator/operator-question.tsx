"use client";

import { useState } from "react";
import { ApiProblem } from "@/api/http";
import {
  answerOperatorQuestion,
  dismissOperatorQuestion,
  type OperatorQuestion,
  reasonMaxLength,
  useOperatorQuestion,
} from "@/api/operator-access";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Field, Input } from "@/components/admin/field";

/**
 * Asked before an operator's refund, order status change, archive or delete
 * is sent (DS-106): a code from their authenticator app, unless one was
 * entered a moment ago, and a reason the restaurant's owner will read. The
 * change waits for the answer; closing the dialog sends nothing.
 */
export function OperatorQuestionDialog() {
  const question = useOperatorQuestion();
  // A new question starts with empty fields.
  return question ? <Question key={keyOf(question)} asked={question} /> : null;
}

const keys = new WeakMap<OperatorQuestion, number>();
let count = 0;
function keyOf(question: OperatorQuestion) {
  let key = keys.get(question);
  if (key === undefined) {
    count += 1;
    key = count;
    keys.set(question, key);
  }
  return key;
}

function Question({ asked }: { asked: OperatorQuestion }) {
  const [code, setCode] = useState("");
  const [reason, setReason] = useState(asked.reason);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [wrongCode, setWrongCode] = useState(false);
  const [failure, setFailure] = useState<unknown>();

  const codeMissing = asked.needsCode && !/^\d{6}$/.test(code);
  const reasonMissing = reason.trim() === "";

  async function send() {
    setTried(true);
    setWrongCode(false);
    setFailure(undefined);
    if (codeMissing || reasonMissing) return;
    setBusy(true);
    try {
      await answerOperatorQuestion({ code, reason });
    } catch (error) {
      if (error instanceof ApiProblem && error.status === 422) {
        setWrongCode(true);
        setCode("");
      } else setFailure(error);
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title={asked.needsCode ? "Enter a code and a reason" : "Give a reason"}
      action="Continue"
      busyAction="Checking…"
      variant="dark"
      busy={busy}
      error={failure}
      errorTitle="The code could not be checked"
      onConfirm={() => void send()}
      onClose={dismissOperatorQuestion}
      fields={
        <>
          {asked.needsCode ? (
            <Field
              label="Code from your authenticator app"
              error={
                wrongCode
                  ? "That code is not right, or it was used before. Wait for a new code and try again."
                  : tried && codeMissing
                    ? "Enter the 6 digits from your app."
                    : undefined
              }
            >
              {(props) => (
                <Input
                  {...props}
                  name="operator-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  className="max-w-40 text-lg font-semibold tracking-[0.2em] tabular-nums"
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.replace(/\D/g, ""))
                  }
                />
              )}
            </Field>
          ) : null}
          <Field
            label="Reason"
            hint="The restaurant's owner reads this in their activity log."
            error={tried && reasonMissing ? "Give a reason." : undefined}
          >
            {(props) => (
              <Input
                {...props}
                name="operator-reason"
                autoComplete="off"
                maxLength={reasonMaxLength}
                autoFocus={!asked.needsCode}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </Field>
        </>
      }
    >
      <p>
        {asked.needsCode
          ? "As an operator, you make this change under your own name. It needs a fresh code and a reason."
          : "As an operator, you make this change under your own name. Your last code still counts, so it needs only a reason."}
      </p>
    </ConfirmDialog>
  );
}
