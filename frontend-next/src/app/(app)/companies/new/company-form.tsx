"use client";

import { AlertCircle } from "lucide-react";
import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import {
  createCompanyAction,
  type CreateCompanyState,
} from "./actions";

const INITIAL: CreateCompanyState = {};

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="text-xs text-danger" role="alert">
      {message}
    </p>
  );
}

export function CompanyForm() {
  const [state, formAction, pending] = useActionState(
    createCompanyAction,
    INITIAL,
  );

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="identifier">Identifier</Label>
          <Input
            id="identifier"
            name="identifier"
            required
            maxLength={50}
            placeholder="ACME-001"
            autoComplete="off"
            aria-describedby="identifier-help"
            aria-invalid={state.fieldErrors?.identifier ? true : undefined}
            className="num"
          />
          <p id="identifier-help" className="text-xs text-muted-foreground">
            The key used in CSV uploads. Normalised to upper case.
          </p>
          <FieldError message={state.fieldErrors?.identifier} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            name="name"
            required
            maxLength={160}
            aria-invalid={state.fieldErrors?.name ? true : undefined}
          />
          <FieldError message={state.fieldErrors?.name} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="industry">Industry</Label>
        <Input
          id="industry"
          name="industry"
          required
          maxLength={100}
          aria-invalid={state.fieldErrors?.industry ? true : undefined}
        />
        <FieldError message={state.fieldErrors?.industry} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="description">
          Description <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="description"
          name="description"
          rows={3}
          maxLength={2000}
          aria-invalid={state.fieldErrors?.description ? true : undefined}
        />
        <FieldError message={state.fieldErrors?.description} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="website">
          Website <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="website"
          name="website"
          maxLength={255}
          placeholder="https://example.com"
          aria-invalid={state.fieldErrors?.website ? true : undefined}
        />
        <FieldError message={state.fieldErrors?.website} />
      </div>

      <div className="flex items-center gap-2 pt-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create company"}
        </Button>
      </div>
    </form>
  );
}
