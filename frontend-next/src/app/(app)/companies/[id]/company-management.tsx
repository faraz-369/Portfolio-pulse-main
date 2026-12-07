"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useActionState, useMemo } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Company } from "@/lib/api/types";

import {
  createSubmitterAction,
  deactivateCompanyAction,
  updateCompanyAction,
  type CompanyActionState,
} from "./actions";

const INITIAL: CompanyActionState = {};

function ActionMessage({ state }: { state: CompanyActionState }) {
  if (!state.message) return null;
  const success = state.status === "success";
  return (
    <p
      role={success ? "status" : "alert"}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
        success
          ? "border-success/20 bg-success-soft text-success"
          : "border-danger/20 bg-danger-soft text-danger"
      }`}
    >
      {success ? (
        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      ) : (
        <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      )}
      {state.message}
    </p>
  );
}

export function CompanyManagement({ company }: { company: Company }) {
  const updateAction = useMemo(
    () => updateCompanyAction.bind(null, company.id),
    [company.id],
  );
  const submitterAction = useMemo(
    () => createSubmitterAction.bind(null, company.id),
    [company.id],
  );
  const deactivateAction = useMemo(
    () => deactivateCompanyAction.bind(null, company.id),
    [company.id],
  );
  const [updateState, updateFormAction, updatePending] = useActionState(
    updateAction,
    INITIAL,
  );
  const [submitterState, submitterFormAction, submitterPending] = useActionState(
    submitterAction,
    INITIAL,
  );
  const [deactivateState, deactivateFormAction, deactivatePending] =
    useActionState(deactivateAction, INITIAL);

  return (
    <section
      className="mb-6 grid gap-4 xl:grid-cols-2"
      aria-label="Company administration"
    >
      <Card>
        <CardHeader>
          <CardTitle>Edit company</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={updateFormAction} className="space-y-3" noValidate>
            <ActionMessage state={updateState} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="edit-identifier">Identifier</Label>
                <Input
                  id="edit-identifier"
                  name="identifier"
                  defaultValue={company.identifier}
                  required
                  maxLength={50}
                />
                {updateState.fieldErrors?.identifier ? (
                  <p role="alert" className="text-xs text-danger">
                    {updateState.fieldErrors.identifier}
                  </p>
                ) : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-company-name">Name</Label>
                <Input
                  id="edit-company-name"
                  name="name"
                  defaultValue={company.name}
                  required
                  maxLength={160}
                />
                {updateState.fieldErrors?.name ? (
                  <p role="alert" className="text-xs text-danger">
                    {updateState.fieldErrors.name}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-industry">Industry</Label>
              <Input
                id="edit-industry"
                name="industry"
                defaultValue={company.industry}
                required
                maxLength={100}
              />
              {updateState.fieldErrors?.industry ? (
                <p role="alert" className="text-xs text-danger">
                  {updateState.fieldErrors.industry}
                </p>
              ) : null}
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-description">Description</Label>
              <Textarea
                id="edit-description"
                name="description"
                defaultValue={company.description ?? ""}
                rows={2}
                maxLength={2000}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-website">Website</Label>
              <Input
                id="edit-website"
                name="website"
                defaultValue={company.website ?? ""}
                maxLength={255}
              />
            </div>
            <Button type="submit" disabled={updatePending}>
              {updatePending ? "Saving…" : "Save company"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Add company submitter</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={submitterFormAction} className="space-y-3" noValidate>
              <ActionMessage state={submitterState} />
              <div className="space-y-1">
                <Label htmlFor="submitter-name">Full name</Label>
                <Input
                  id="submitter-name"
                  name="full_name"
                  autoComplete="name"
                  required
                  maxLength={160}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="submitter-email">Email</Label>
                <Input
                  id="submitter-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="submitter-password">Temporary password</Label>
                <Input
                  id="submitter-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={256}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  At least 12 characters. The password is not displayed after
                  account creation.
                </p>
              </div>
              <Button type="submit" disabled={submitterPending}>
                {submitterPending ? "Creating…" : "Create submitter"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Company status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Deactivation preserves the company and its reporting history.
              New uploads are not accepted for inactive companies.
            </p>
            <ActionMessage state={deactivateState} />
            {company.status === "active" ? (
              <form
                action={deactivateFormAction}
                onSubmit={(event) => {
                  if (
                    !window.confirm(
                      "Deactivate this company? Its reporting history will be preserved.",
                    )
                  ) {
                    event.preventDefault();
                  }
                }}
              >
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={deactivatePending}
                >
                  {deactivatePending ? "Deactivating…" : "Deactivate company"}
                </Button>
              </form>
            ) : (
              <p className="text-sm font-medium text-muted-foreground">
                This company is inactive.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
