/**
 * 生成符合 scalar-api-docs-style 规范的内联二列枚举 Markdown 表格。
 */
export function toMarkdownEnumTable(
  title: string,
  items: ReadonlyArray<{ value: string | number; label: string }>,
): string {
  const rows = items.map((item) => `| \`${item.value}\` | ${item.label} |`);
  return [title, "| 参数 | 描述 |", "| :--- | :--- |", ...rows].join("\n");
}
