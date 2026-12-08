import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitepress';

const pluginRoot = new URL('../../plugins/', import.meta.url);
const pluginPages = readdirSync(pluginRoot, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && /^[a-z][a-z0-9-]*$/.test(entry.name))
  .map(({ name }) => name).concat('push').sort()
  .map(id => {
    const page = readFileSync(new URL(`../plugins/${id}.md`, import.meta.url), 'utf8');
    const title = page.match(/^# (.+)$/m)?.[1];
    if (!title) throw new Error(`Missing plugin documentation title: docs/plugins/${id}.md`);
    return { text: title, link: `/plugins/${id}` };
  });

export default defineConfig({
  lang: 'zh-CN',
  title: 'Metro Dashboard',
  description: 'Metro Dashboard 使用与开发文档',
  base: process.env.DOCS_BASE || '/',
  srcExclude: ['wp81-fidelity-backlog.md'],
  themeConfig: {
    nav: [
      { text: '快速开始', link: '/getting-started' },
      { text: 'GitHub', link: 'https://github.com/yaotutu/metro-dashboard' },
    ],
    sidebar: [
      { text: '使用指南', items: [
        { text: '快速开始', link: '/getting-started' },
        { text: '配置和数据接入', link: '/data-sources' },
        { text: '磁贴目录', link: '/tiles' },
      ] },
      { text: '插件目录', items: pluginPages },
      { text: '开发', items: [{ text: '项目架构', link: '/architecture' }] },
    ],
    search: { provider: 'local' },
    outline: { label: '本页内容' },
  },
});
