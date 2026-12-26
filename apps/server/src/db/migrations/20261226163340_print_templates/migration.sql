CREATE TABLE "print_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"organization_id" uuid,
	"name" varchar NOT NULL,
	"scene_code" varchar NOT NULL,
	"template" jsonb NOT NULL,
	"field_bindings" jsonb NOT NULL,
	"pagination_settings" jsonb NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"remark" text,
	"created_by_user_id" uuid NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "print_templates_default_active" CHECK (not "is_default" or ("enabled" and "deleted_at" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "print_templates_system_default_idx" ON "print_templates" ("scene_code") WHERE "is_default" and "organization_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "print_templates_org_default_idx" ON "print_templates" ("organization_id","scene_code") WHERE "is_default" and "organization_id" is not null;--> statement-breakpoint
CREATE INDEX "print_templates_available_idx" ON "print_templates" ("organization_id","scene_code","enabled","sort_order","id") WHERE "deleted_at" is null;--> statement-breakpoint
ALTER TABLE "print_templates" ADD CONSTRAINT "print_templates_created_by_user_id_users_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "print_templates" ADD CONSTRAINT "print_templates_updated_by_user_id_users_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "print_templates" ADD CONSTRAINT "print_templates_organization_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;
--> statement-breakpoint
COMMENT ON TABLE print_templates IS '系统及组织的业务单据打印模板，保存场景、版式、绑定和分页规则';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.id IS '打印模板唯一标识';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.organization_id IS '所属组织 ID，空值表示平台统一维护的系统模板';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.name IS '用户可见的模板名称';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.scene_code IS '单一打印场景编码，决定字段目录及适用业务';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.template IS 'pdfme 原生模板定义，包含纸张、边距、组件、位置和样式';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.field_bindings IS '表格数据源、列映射及确认过的表头顺序';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.pagination_settings IS '分页方式、续页表头、页码、合计和签字规则及页尾组件引用';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.is_default IS '是否为所属范围及打印场景的默认模板';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.enabled IS '是否允许参与业务打印';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.sort_order IS '同范围模板顺序，数值小者优先';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.version IS '并发修改校验版本，每次有效更新递增';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.remark IS '模板使用备注';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.created_by_user_id IS '创建模板的用户 ID';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.updated_by_user_id IS '最后修改模板的用户 ID';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.created_at IS '模板创建时间';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.updated_at IS '模板最后修改时间';
--> statement-breakpoint
COMMENT ON COLUMN print_templates.deleted_at IS '逻辑删除时间，空值表示未删除';
