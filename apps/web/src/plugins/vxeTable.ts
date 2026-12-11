import "vxe-pc-ui/lib/style.css";
import "vxe-table/lib/style.css";
import type { App } from "vue";
import { VxeIcon, VxePager, VxeSelect, VxeOption } from "vxe-pc-ui";
import { VxeColumn, VxeGrid, VxeTable } from "vxe-table";

/** 注册表格及其分页、选择控件；新版通用控件由 vxe-pc-ui 提供。 */
export function useVxeTable(app: App) {
  app.use(VxeIcon).use(VxePager).use(VxeSelect).use(VxeOption);
  app.use(VxeColumn).use(VxeGrid).use(VxeTable);
}
