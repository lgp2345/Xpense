-- 仅补缺，不重建系统角色授权，不覆盖组织的自定义权限名、菜单顺序或可见性。
INSERT INTO permissions (key, name, resource, action, description)
SELECT resource || ':' || action, label, resource, action, label
FROM (VALUES
  ('ai_usage', 'read', '查看 AI 用量概览'),
  ('ai_usage', 'details', '查看 AI 使用明细'),
  ('ai_quotas', 'read', '查看成员额度'),
  ('ai_quotas', 'update', '单独修改成员额度'),
  ('ai_quotas', 'batch_update', '批量修改成员额度')
) AS items(resource, action, label)
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.organization_id IS NULL AND r.is_system AND r.key IN ('owner', 'admin')
  AND p.key IN ('ai_usage:read', 'ai_usage:details', 'ai_quotas:read', 'ai_quotas:update', 'ai_quotas:batch_update')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO menus (organization_id, type, name, icon, is_visible, sort_order)
SELECT o.id, 'directory', 'AI 用量管理', 'Shapes', true,
  COALESCE((SELECT max(m.sort_order) FROM menus m WHERE m.organization_id = o.id AND m.parent_id IS NULL), 20) + 10
FROM organizations o
WHERE NOT EXISTS (
  SELECT 1 FROM menus m WHERE m.organization_id = o.id AND m.type = 'directory'
    AND m.name = 'AI 用量管理' AND m.parent_id IS NULL
)
AND (SELECT count(*) FROM menus m WHERE m.organization_id = o.id
  AND m.route_key IN ('AiUsage', 'AiQuotas', 'AiUsageDetails')) < 3;
--> statement-breakpoint
WITH directories AS (
  SELECT organization_id, min(id) AS id FROM menus
  WHERE type = 'directory' AND name = 'AI 用量管理' AND parent_id IS NULL
  GROUP BY organization_id
)
INSERT INTO menus (organization_id, parent_id, type, name, route_key, icon, permission_code,
  is_external, is_visible, keep_alive, sort_order)
SELECT d.organization_id, d.id, 'menu', v.label, v.route_key, v.icon, v.permission_code,
  false, true, false, v.sort_order
FROM directories d CROSS JOIN (VALUES
  ('用量概览', 'AiUsage', 'LayoutDashboard', 'ai_usage:read', 0),
  ('成员额度', 'AiQuotas', 'Users', 'ai_quotas:read', 10),
  ('使用明细', 'AiUsageDetails', 'ScrollText', 'ai_usage:details', 20)
) AS v(label, route_key, icon, permission_code, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM menus m WHERE m.organization_id = d.organization_id AND m.route_key = v.route_key
);
--> statement-breakpoint
INSERT INTO menus (organization_id, parent_id, type, name, permission_code, sort_order)
SELECT m.organization_id, m.id, 'button', v.label, v.permission_code, v.sort_order
FROM menus m CROSS JOIN (VALUES
  ('单独修改成员额度', 'ai_quotas:update', 100),
  ('批量修改成员额度', 'ai_quotas:batch_update', 110)
) AS v(label, permission_code, sort_order)
WHERE m.route_key = 'AiQuotas' AND m.type = 'menu' AND m.is_external = false
  AND NOT EXISTS (
    SELECT 1 FROM menus child WHERE child.organization_id = m.organization_id
      AND child.parent_id = m.id AND child.permission_code = v.permission_code
  );
