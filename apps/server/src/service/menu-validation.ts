import { BadRequestException } from "../common/exception";

const INTERNAL_PATH_CONTROL_OR_SPACE = /[\s\u0000-\u001f\u007f\\]/;
const ROUTE_NAME_REGEX = /^[A-Za-z][A-Za-z0-9_-]*$/;
const COMPONENT_PATH_REGEX = /^(?:layout|views)\/[A-Za-z0-9/_-]+\.(?:vue|tsx)$/;
const ICON_IDENTIFIER_REGEX =
  /^(?:IF-[A-Za-z0-9_-]+(?: [A-Za-z0-9_-]+)?|[A-Za-z0-9][A-Za-z0-9:/_-]*)$/;

export function isSafeInternalPath(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return false;
  if (INTERNAL_PATH_CONTROL_OR_SPACE.test(trimmed)) return false;
  if (trimmed.includes("://") || trimmed.includes("?")) return false;
  const segments = trimmed.split("/");
  return !segments.some((segment) => segment === "..");
}

export function isSafeRouteName(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return ROUTE_NAME_REGEX.test(trimmed);
}

export function isSafeComponentPath(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.includes("..")) return false;
  return COMPONENT_PATH_REGEX.test(trimmed);
}

export function isSafeIconName(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.includes("://") || trimmed.includes("<") || trimmed.includes(">")) {
    return false;
  }
  return ICON_IDENTIFIER_REGEX.test(trimmed);
}

export function assertValidMenuFields(input: {
  menuType: number;
  name?: string | null;
  path?: string | null;
  component?: string | null;
  redirect?: string | null;
  activePath?: string | null;
  icon?: string | null;
  extraIcon?: string | null;
}): void {
  if (input.menuType === 1) return;

  if (input.name && !isSafeRouteName(input.name)) {
    throw new BadRequestException(
      "Route name must start with a letter and contain only letters, digits, underscores, or hyphens",
    );
  }
  if (input.path && !isSafeInternalPath(input.path)) {
    throw new BadRequestException(
      "Route path must be an internal path starting with /",
    );
  }
  if (input.component && !isSafeComponentPath(input.component)) {
    throw new BadRequestException(
      "Component path must be under layout/ or views/ and end with .vue or .tsx",
    );
  }
  if (input.redirect && !isSafeInternalPath(input.redirect)) {
    throw new BadRequestException(
      "Redirect target must be an internal path starting with /",
    );
  }
  if (input.activePath && !isSafeInternalPath(input.activePath)) {
    throw new BadRequestException(
      "Active path must be an internal path starting with /",
    );
  }
  if (input.icon && !isSafeIconName(input.icon)) {
    throw new BadRequestException(
      "Menu icon must be a valid icon identifier without HTML or URLs",
    );
  }
  if (input.extraIcon && !isSafeIconName(input.extraIcon)) {
    throw new BadRequestException(
      "Extra menu icon must be a valid icon identifier without HTML or URLs",
    );
  }
}
