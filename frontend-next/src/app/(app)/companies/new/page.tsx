import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { requireUser } from "@/lib/auth/session";

import { CompanyForm } from "./company-form";

export const metadata: Metadata = { title: "New company" };

export default async function NewCompanyPage() {
  await requireUser(["admin"]);

  return (
    <div className="max-w-2xl">
      <div className="mb-3">
        <Button variant="ghost" size="sm" render={<Link href="/companies" />}>
          <ArrowLeft aria-hidden="true" />
          Companies
        </Button>
      </div>

      <PageHeader
        title="New company"
        description="A company is the subject of a report. Its identifier must match the CSV column exactly after normalisation."
      />

      <Card>
        <CardContent className="py-2">
          <CompanyForm />
        </CardContent>
      </Card>
    </div>
  );
}
