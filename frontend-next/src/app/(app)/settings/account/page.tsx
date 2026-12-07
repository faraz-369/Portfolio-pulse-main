import type { Metadata } from "next";

import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/nav";

import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Account settings" };

export default async function AccountSettingsPage() {
  const user = await requireUser();

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Account"
        description="Your identity and credentials. Roles and company links are managed by an administrator."
      />

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted-foreground">Name</dt>
                <dd className="mt-0.5 text-foreground">{user.full_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Email</dt>
                <dd className="mt-0.5 break-all text-foreground">{user.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Role</dt>
                <dd className="mt-0.5 text-foreground">{ROLE_LABELS[user.role]}</dd>
              </div>
            </dl>
            {user.company_id ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Linked to company <span className="num">{user.company_id.slice(0, 8)}</span>.
                You can see that company&apos;s submissions and analytics only.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Change password</CardTitle>
            <p className="text-xs text-muted-foreground">
              The current password is required, and the check happens on the API,
              not in the browser.
            </p>
          </CardHeader>
          <CardContent>
            <PasswordForm />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
