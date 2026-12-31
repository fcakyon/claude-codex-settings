export const locales = {
  en: { path: "/", og: "en_US", alternate: "zh-CN" },
  "zh-CN": { path: "/zh-cn/", og: "zh_CN", alternate: "en" },
} as const;

export type Locale = keyof typeof locales;

export const translations = {
  en: {
    languageLabel: "简体中文",
    stars: "stars",
    downloads: "downloads",
    downloadSource: (releases: string, date: string) => `ZIP downloads across ${releases} GitHub releases. Updated ${date}.`,
    skipToContent: "Skip to main content",
    copied: "Copied to clipboard",
    primaryNav: "Primary navigation",
    footer: {
      madeBy: ["Made by ", ""],
      sitemap: "Sitemap",
    },
    settings: {
      meta: {
        title: "Claude Settings: Battle-Tested Agent Skills & Configs",
        description:
          "Battle-tested skills, plugins, hooks and settings for Claude Code, Codex, Antigravity, Grok Build, Kimi and more.",
        imageAlt:
          "Claude Settings: Teach your AI agent how to ship. Logos of Claude, Codex, Antigravity and Grok Build on white tiles.",
      },
      nav: [
        ["Settings", "/settings/"],
        ["Plugins", "/plugins/"],
        ["Skills", "/skills/"],
        ["Install", "/guides/install-agent-skills/"],
      ],
      hero: {
        title: "Teach your AI agent how to ship",
        description: (providers: string) =>
          `Battle-tested skills, plugins, hooks and settings for Claude Code, Codex, Antigravity and Grok Build, with ${providers} configs.`,
        browse: (count: number) => `Browse ${count} plugins`,
        install: "Install guide",
      },
      configuration: {
        title: "Add the marketplace",
        description: "Run one command in your tool, then install plugins by name.",
        copyCommand: "Copy the command for",
        tools: [
          "Then run <code>claude plugin install plugin_name@claude-settings</code>.",
          "Then run <code>codex plugin add plugin_name@claude-settings</code> and start a new session.",
          "Then run <code>agent</code> and enter <code>/plugin</code> to pick a plugin.",
          "Run it inside a clone of this repository.",
        ],
      },
      plugins: {
        title: "Featured plugins",
        browse: (count: number) => `All ${count} plugins`,
      },
    },
    plugins: {
      meta: {
        title: "Agent Plugins for Claude Code, Codex, Antigravity & Grok",
        description:
          "Make your AI agent an expert in anything with battle-tested skills, hooks and agents for Claude, Codex and Antigravity.",
        imageAlt:
          "Agent Plugins: Make your AI agent an expert in anything. Logos of Claude, Codex, Antigravity and Grok Build joined by a lime plug.",
      },
      nav: [
        ["Browse", "#browse"],
        ["Install", "#install"],
        ["Compatibility", "#compatibility"],
      ],
      hero: {
        title: "Make your AI agent an expert in anything",
        description: "Battle-tested skills, hooks and agents for Claude Code, Codex, Antigravity and Grok Build.",
        skillZips: "Browse skill ZIPs",
      },
      compatibility: {
        title: "Supported tools",
        tools: [
          "Plugins, skills, agents, hooks and commands",
          "Plugins, skills and shared agent guidance",
          "Plugins, skills and project guidance",
          "Skills and MCP servers in native plugins",
        ],
      },
      directory: {
        search: "Search plugins and skills…",
        available: "Available plugins",
        columns: ["#", "Plugin", "Description", "Supported tools", "Link"],
        view: "View plugin",
        empty: "No plugins match that search.",
        installVia: "Install via",
        chooseTool: "Choose a tool",
        addMarketplace: "Add marketplace (one time)",
        installPlugin: "Install plugin",
        copyMarketplace: "Copy marketplace command",
        copyInstall: "Copy install command",
        note: "Select a plugin name to change the command.",
        unavailable: "is not available for",
        shown: "plugins shown",
      },
    },
    editor: {
      files: "Repository files",
      tabs: "Configuration files",
      copy: "Copy clone URL",
    },
    github: "View on GitHub",
  },
  "zh-CN": {
    languageLabel: "English",
    stars: "个星标",
    downloads: "次下载",
    downloadSource: (releases: string, date: string) => `${releases} 个 GitHub 版本的 ZIP 下载总次数。更新于 ${date}。`,
    skipToContent: "跳到主要内容",
    copied: "已复制到剪贴板",
    primaryNav: "主导航",
    footer: {
      madeBy: ["由 ", " 制作"],
      sitemap: "网站地图",
    },
    settings: {
      meta: {
        title: "Claude Settings：实战验证的 AI 智能体技能、插件与配置",
        description:
          "经实战验证的 Claude Code、Codex、Antigravity 与 Grok Build 技能、插件、钩子与配置，并支持 Kimi、MiniMax 与 GLM。",
        imageAlt:
          "Claude Settings 预览卡：教你的 AI 智能体高效交付，白色卡片上展示 Claude、Codex、Antigravity 与 Grok Build 图标。",
      },
      nav: [
        ["安装", "#install"],
        ["插件", "#plugins"],
      ],
      hero: {
        title: "教你的 AI 编程智能体高效交付",
        description: (providers: string) =>
          `经实战验证的技能、插件、钩子与配置，适用于 Claude Code、Codex、Antigravity 与 Grok Build，并附带 ${providers} 配置。`,
        browse: (count: number) => `浏览 ${count} 个插件`,
        install: "安装指南",
      },
      configuration: {
        title: "添加插件市场",
        description: "在你的工具中运行一条命令，然后按名称安装插件。",
        copyCommand: "复制以下工具的命令：",
        tools: [
          "然后运行 <code>claude plugin install plugin_name@claude-settings</code>。",
          "然后运行 <code>codex plugin add plugin_name@claude-settings</code>，并开启新会话。",
          "然后运行 <code>agent</code>，输入 <code>/plugin</code> 选择插件。",
          "请在本仓库的克隆目录中运行。",
        ],
      },
      plugins: {
        title: "精选插件",
        browse: (count: number) => `全部 ${count} 个插件`,
      },
    },
    plugins: {
      meta: {
        title: "Agent Plugins：实战验证的 AI 智能体插件与技能目录",
        description: "用经实战验证的技能、钩子与智能体，让 Claude Code、Codex、Antigravity 与 Grok Build 胜任各类工程任务。",
        imageAlt:
          "Agent Plugins 预览卡：让你的 AI 智能体精通各类工程任务，青柠色插头连接 Claude、Codex、Antigravity 与 Grok Build 图标。",
      },
      nav: [
        ["浏览", "#browse"],
        ["安装", "#install"],
        ["兼容性", "#compatibility"],
      ],
      hero: {
        title: "让你的 AI 编程智能体精通各类工程任务",
        description: "适用于 Claude Code、Codex、Antigravity 与 Grok Build 的实战技能、钩子与智能体。",
        skillZips: "浏览技能 ZIP 包",
      },
      compatibility: {
        title: "支持的工具",
        tools: [
          "插件、技能、智能体、钩子和命令",
          "插件、技能和共享智能体指引",
          "插件、技能和项目指引",
          "原生插件中的技能与 MCP 服务器",
        ],
      },
      directory: {
        search: "搜索插件和技能…",
        available: "可用插件",
        columns: ["#", "插件", "说明", "支持的工具", "链接"],
        view: "查看插件",
        empty: "没有插件符合当前搜索。",
        installVia: "安装工具：",
        chooseTool: "选择工具",
        addMarketplace: "添加插件市场（仅需一次）",
        installPlugin: "安装插件",
        copyMarketplace: "复制插件市场命令",
        copyInstall: "复制安装命令",
        note: "选择插件名称即可更新安装命令。",
        unavailable: "暂不支持",
        shown: "个插件",
      },
    },
    editor: {
      files: "仓库文件",
      tabs: "配置文件",
      copy: "复制克隆地址",
    },
    github: "在 GitHub 查看",
  },
} as const;
