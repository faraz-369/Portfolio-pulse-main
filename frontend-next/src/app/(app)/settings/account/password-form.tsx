"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { changePasswordAction, type PasswordState } from "./actions";

const INITIAL: PasswordState = {};

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs text-danger">
      {message}
    </p>
  );
}

export function PasswordForm() {
  const [state, formAction, pending] = useActionState(
    changePasswordAction,
    INITIAL,
  );

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.status === "success" && state.message ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-success/20 bg-success-soft px-3 py-2 text-sm text-success"
        >
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.message}</span>
        </div>
      ) : null}

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.message}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="current_password">Current password</Label>
        <Input
          id="current_password"
          name="current_password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={state.fieldErrors?.current_password ? true : undefined}
          aria-describedby="current-password-error"
        />
        <FieldError
          id="current-password-error"
          message={state.fieldErrors?.current_password}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="new_password">New password</Label>
          <Input
            id="new_password"
            name="new_password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={256}
            required
            aria-invalid={state.fieldErrors?.new_password ? true : undefined}
            aria-describedby="new-password-help"
          />
          <p id="new-password-help" className="text-xs text-muted-foreground">
            At least 12 characters.
          </p>
          <FieldError
            id="new-password-error"
            message={state.fieldErrors?.new_password}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirm_password">Repeat new password</Label>
          <Input
            id="confirm_password"
            name="confirm_password"
            type="password"
            autoComplete="new-password"
            required
            aria-invalid={state.fieldErrors?.confirm_password ? true : undefined}
            aria-describedby="confirm-password-error"
          />
          <FieldError
            id="confirm-password-error"
            message={state.fieldErrors?.confirm_password}
          />
        </div>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "Changing…" : "Change password"}
      </Button>
    </form>
  );
}
