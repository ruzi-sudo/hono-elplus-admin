import process from "node:process";
import readline from "node:readline";

const ALLOWED_PUSH_BRANCHES = new Set(["main", "dev"]);

/**
 * pre-push 守卫：禁止直接将本地开发/分叉分支推送到远端
 */
async function guardPushRefs(): Promise<void> {
  const refs: string[] = [];
  for await (const line of readline.createInterface({ input: process.stdin })) {
    const [localRef, , remoteRef] = line.trim().split(/\s+/);
    if (localRef?.startsWith("refs/heads/") && remoteRef?.startsWith("refs/heads/")) {
      refs.push(
        `${localRef.slice("refs/heads/".length)} -> ${remoteRef.slice("refs/heads/".length)}`
      );
    }
  }
  const disallowed = refs.filter(ref => {
    const destination = ref.split(" -> ")[1];
    return !ALLOWED_PUSH_BRANCHES.has(destination);
  });
  if (disallowed.length) {
    console.error(`[git-guard] 禁止推送非白名单目标分支: ${disallowed.join(", ")}`);
    console.error(
      "[git-guard] 请先合并到本地 dev（通过 pnpm test & pnpm build）后再推送 origin/dev。"
    );
    process.exit(1);
  }
}

await guardPushRefs();
