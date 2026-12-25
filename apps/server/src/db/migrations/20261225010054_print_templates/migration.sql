CREATE TABLE "print_hidden" (
	"organization_id" uuid NOT NULL,
	"template_id" uuid,
	"property_id" uuid,
	CONSTRAINT "print_hidden_pkey" PRIMARY KEY("template_id","property_id")
);
--> statement-breakpoint
CREATE TABLE "print_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"receipt_id" uuid NOT NULL UNIQUE,
	"document" jsonb NOT NULL,
	"operator_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "print_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid NOT NULL,
	"property_id" uuid,
	"name" text NOT NULL,
	"creator" text NOT NULL,
	"built_in" boolean DEFAULT false NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"published" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"draft" jsonb NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "print_template_scope" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "print_versions" (
	"organization_id" uuid NOT NULL,
	"template_id" uuid,
	"version" integer,
	"layout" jsonb NOT NULL,
	"author" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "print_versions_pkey" PRIMARY KEY("template_id","version")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "print_base_once" ON "print_templates" ("organization_id") WHERE "built_in";--> statement-breakpoint
CREATE UNIQUE INDEX "print_org_default" ON "print_templates" ("organization_id") WHERE "is_default" and "property_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "print_property_default" ON "print_templates" ("organization_id","property_id") WHERE "is_default" and "property_id" is not null;--> statement-breakpoint
ALTER TABLE "print_hidden" ADD CONSTRAINT "print_hidden_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "print_hidden" ADD CONSTRAINT "print_hidden_X2ZJWFzKcDRJ_fkey" FOREIGN KEY ("organization_id","template_id") REFERENCES "print_templates"("organization_id","id");--> statement-breakpoint
ALTER TABLE "print_hidden" ADD CONSTRAINT "print_hidden_ahIr0dzTEP9d_fkey" FOREIGN KEY ("organization_id","property_id") REFERENCES "rental_properties"("organization_id","id");--> statement-breakpoint
ALTER TABLE "print_receipts" ADD CONSTRAINT "print_receipts_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "print_receipts" ADD CONSTRAINT "print_receipts_qI3qT6brI7Ls_fkey" FOREIGN KEY ("organization_id","contract_id","receipt_id") REFERENCES "rental_cash_entries"("organization_id","contract_id","id");--> statement-breakpoint
ALTER TABLE "print_templates" ADD CONSTRAINT "print_templates_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "print_templates" ADD CONSTRAINT "print_templates_CwS1HqCTKVDM_fkey" FOREIGN KEY ("organization_id","property_id") REFERENCES "rental_properties"("organization_id","id");--> statement-breakpoint
ALTER TABLE "print_versions" ADD CONSTRAINT "print_versions_organization_id_organizations_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id");--> statement-breakpoint
ALTER TABLE "print_versions" ADD CONSTRAINT "print_versions_1rzNoJDNwMGs_fkey" FOREIGN KEY ("organization_id","template_id") REFERENCES "print_templates"("organization_id","id");
--> statement-breakpoint
INSERT INTO permissions (key,name,resource,action)
SELECT code,label,split_part(code,':',1),split_part(code,':',2) FROM (VALUES ('print_templates:read','打印模板'),('print_templates:organization','管理组织模板'),('print_templates:property','管理房产模板'),('print_templates:edit','编辑打印模板'),('print_templates:publish','发布打印模板'),('rental_receipts:print','打印收款单')) v(code,label) ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO role_permissions (role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.is_system AND r.organization_id IS NULL AND r.key IN ('owner','admin')
AND p.key IN ('print_templates:read','print_templates:organization','print_templates:property','print_templates:edit','print_templates:publish','rental_receipts:print') ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO menus (organization_id,parent_id,type,name,route_key,icon,permission_code,is_external,is_visible,keep_alive,sort_order)
SELECT organization_id,parent_id,'menu','打印模板','PrintTemplates','ReceiptText','print_templates:read',false,true,false,45
FROM menus WHERE route_key='RentalBills' AND type='menu' ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO menus (organization_id,parent_id,type,name,permission_code,sort_order)
SELECT m.organization_id,m.id,'button',a.label,a.code,a.ord FROM menus m JOIN (VALUES ('print_templates:organization','管理组织模板',180,'PrintTemplates'),('print_templates:property','管理房产模板',181,'PrintTemplates'),('print_templates:edit','编辑打印模板',182,'PrintTemplates'),('print_templates:publish','发布打印模板',183,'PrintTemplates'),('rental_receipts:print','打印收款单',184,'RentalBills')) a(code,label,ord,route) ON m.route_key=a.route
WHERE m.type='menu' ON CONFLICT DO NOTHING;
