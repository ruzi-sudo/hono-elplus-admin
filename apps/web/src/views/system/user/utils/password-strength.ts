import { ZxcvbnFactory } from "@zxcvbn-ts/core";
import { dictionary as commonDictionary, adjacencyGraphs } from "@zxcvbn-ts/language-common";
import { dictionary as englishDictionary } from "@zxcvbn-ts/language-en";

const estimator = new ZxcvbnFactory({
  dictionary: { ...commonDictionary, ...englishDictionary },
  graphs: adjacencyGraphs
});

/** 返回密码强度等级；空输入沿用未评分状态。 */
export function getPasswordStrength(password: string): number {
  return password.length === 0 ? -1 : estimator.check(password).score;
}
