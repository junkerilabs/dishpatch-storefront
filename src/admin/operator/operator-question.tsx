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
      title={asked.needsCode ? "Enter code and reason" : "Enter a reason"}
      action="Continue"
      busyAction="Checking…"
      variant="dark"
      busy={busy}
      error={failure}
      errorTitle="Code could not be checked"
      onConfirm={() => void send()}
      onClose={dismissOperatorQuestion}
      fields={
        <>
          {asked.needsCode ? (
            <Field
              label="Authenticator code"
              error={
                wrongCode
                  ? "That code is incorrect or already used. Wait for a new one."
                  : tried && codeMissing
                    ? "Enter the 6-digit code."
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
            error={tried && reasonMissing ? "Enter a reason." : undefined}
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
      <p>The owner will see your name and reason in the activity log.</p>
    </ConfirmDialog>
  );
}
