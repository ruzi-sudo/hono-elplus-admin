import { defineConfig } from "vitepress";
import { withMermaid } from "vitepress-plugin-mermaid";

export default withMermaid(
  defineConfig({
    lang: "zh-CN",
    title: "hono-elplus-admin Docs",
    description: "全栈 Monorepo 模板长期技术文档与运维手册",
    cleanUrls: true,
    ignoreDeadLinks: true,
    themeConfig: {
      search: {
        provider: "local"
      },
      nav: [
        { text: "文档索引", link: "/README" },
        { text: "项目指南", link: "/project-guide" },
        { text: "安全基线", link: "/security-baseline" },
        { text: "运维手册", link: "/operations" },
        { text: "测试指南", link: "/testing" }
      ],
      sidebar: [
        {
          text: "开发与运维手册",
          items: [
            { text: "开发者文档索引", link: "/README" },
            { text: "项目指南", link: "/project-guide" },
            { text: "模板安全基线", link: "/security-baseline" },
            { text: "运维与部署手册", link: "/operations" },
            { text: "测试与验收指南", link: "/testing" },
            { text: "Git 协作与发布手册", link: "/project/git-workflow" }
          ]
        }
      ]
    }
  })
);
