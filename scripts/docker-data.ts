import fs from "node:fs";
import path from "node:path";

/** Resolve only owned data directories; reject links before creating or deleting data. */
export function dockerDataDirectories(root: string): string[] {
  for (const relative of [
    ".local",
    ".local/docker",
    ".local/docker/mysql",
    ".local/docker/redis"
  ]) {
    const target = path.join(root, relative);
    try {
      const stat = fs.lstatSync(target);
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        throw new Error(`Docker data path must be a real directory: ${relative}`);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return ["mysql", "redis"].map(service => path.join(root, ".local", "docker", service));
}

/** Refuse startup when a legacy volume exists but the matching bind directory is empty. */
export function prepareDockerData(root: string, legacyVolumes: string[]): void {
  const directories = dockerDataDirectories(root);
  for (const [index, service] of ["mysql", "redis"].entries()) {
    const directory = directories[index];
    const hasMigratedData =
      service === "mysql"
        ? fs.existsSync(path.join(directory, "ibdata1"))
        : ["dump.rdb", "appendonly.aof", "appendonlydir"].some(file =>
            fs.existsSync(path.join(directory, file))
          );
    const legacyVolumeName = `hono_elplus_admin_${service}_data`;
    if (legacyVolumes.some(volume => volume.endsWith(`_${legacyVolumeName}`)) && !hasMigratedData) {
      throw new Error(
        `Legacy ${service} volume exists; back up and migrate it to .local/docker/${service} before startup. See docs/operations.md`
      );
    }
  }
  for (const directory of directories) fs.mkdirSync(directory, { recursive: true });
}

/** Delete only explicitly confirmed local database directories, preserving all other local outputs. */
export function resetDockerData(root: string, confirmed: boolean): void {
  if (!confirmed)
    throw new Error("Docker reset deletes data; pass --confirm-delete-data explicitly");
  const directories = dockerDataDirectories(root);
  for (const directory of directories) fs.rmSync(directory, { recursive: true, force: true });
}
