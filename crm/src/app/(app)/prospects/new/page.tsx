import { Plus } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { CompanyForm } from "@/components/company-form";
import { createCompany } from "@/app/actions";

export default function NewCompany() {
  return (
    <div className="max-w-2xl fade-in">
      <PageHeader icon={Plus} eyebrow="Prospectos" title="Nueva empresa" sub="Si ya existe (mismo dominio, teléfono o nombre+ciudad) se actualiza en lugar de duplicarse." />
      <div className="card p-4"><CompanyForm action={createCompany} submitLabel="Crear empresa" compact /></div>
    </div>
  );
}
