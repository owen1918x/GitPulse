import { expect, test } from '@playwright/test';
import { projectSchema } from '../../packages/shared/index';

test('项目文件：右侧文件树浏览、搜索、Markdown 模式切换、保存与冲突审核', async ({ page }) => {
  const project = projectSchema.parse({
    id: 'ws-demo',
    name: 'DemoRepo',
    path: '/mock/demo',
    branch: 'main',
    latest: '',
    remote: '',
    common: '',
    refs: ['main'],
    enabled: true,
  });

  let diskContent = '# Hello GitPulse\n\nInitial paragraph.\n';
  let diskMtime = 1_700_000_000_000;
  let triggerConflict = false;
  const saves: { force?: boolean, expectedMtimeMs?: number, diskMtime: number }[] = [];

  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, projects: [project], config: { ...state.config, onboard: true } } });
  });

  await page.route('**/api/projects/ws-demo/workspace/files/tree**', async (route) => {
    const url = new URL(route.request().url());
    const dir = url.searchParams.get('dir') || '';
    if (!dir) {
      await route.fulfill({
        json: {
          dir: '',
          entries: [
            { name: 'src', path: 'src', type: 'directory' },
            { name: 'README.md', path: 'README.md', type: 'file', sizeBytes: diskContent.length, mtimeMs: diskMtime },
          ],
        },
      });
      return;
    }
    await route.fulfill({
      json: {
        dir,
        entries: [
          { name: 'main.ts', path: 'src/main.ts', type: 'file', sizeBytes: 32, mtimeMs: diskMtime },
        ],
      },
    });
  });

  await page.route('**/api/projects/ws-demo/workspace/files/search**', async (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get('q') || '';
    await route.fulfill({
      json: {
        query: q,
        mode: q.includes('*') ? 'glob' : 'fuzzy',
        entries: [{ path: 'src/main.ts', score: 95 }],
        truncated: false,
      },
    });
  });

  await page.route('**/api/projects/ws-demo/workspace/files/content**', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      const url = new URL(route.request().url());
      const filePath = url.searchParams.get('path') || '';
      if (filePath === 'README.md') {
        await route.fulfill({
          json: {
            path: 'README.md',
            content: diskContent,
            sizeBytes: diskContent.length,
            mtimeMs: diskMtime,
            readonly: false,
            hasUtf8Bom: false,
            eol: 'lf',
            isBinary: false,
          },
        });
        return;
      }
      await route.fulfill({
        json: {
          path: filePath,
          content: 'export const greeting = "hi";\n',
          sizeBytes: 30,
          mtimeMs: diskMtime,
          readonly: false,
          hasUtf8Bom: false,
          eol: 'lf',
          isBinary: false,
        },
      });
      return;
    }

    // PUT save
    const body = route.request().postDataJSON() as { path: string, content: string, force?: boolean, expectedMtimeMs?: number };
    saves.push({ force: body.force, expectedMtimeMs: body.expectedMtimeMs, diskMtime });
    if (triggerConflict && !body.force) {
      await route.fulfill({
        status: 409,
        json: {
          code: 'EXTERNAL_CONFLICT',
          message: '文件已被外部修改',
          diskSnapshot: {
            path: body.path,
            content: '# External Disk Change\n',
            sizeBytes: 23,
            mtimeMs: diskMtime + 1000,
            readonly: false,
            hasUtf8Bom: false,
            eol: 'lf',
            isBinary: false,
          },
        },
      });
      return;
    }
    diskContent = body.content;
    diskMtime += 2000;
    await route.fulfill({ json: { path: body.path, sizeBytes: diskContent.length, mtimeMs: diskMtime } });
  });

  await page.route('**/api/projects/ws-demo/workspace/diff/refs', route =>
    route.fulfill({ json: { currentBranch: 'main', defaultBaseBranch: 'main', branches: ['main'], recentCommits: [] } }));
  await page.route('**/api/projects/ws-demo/workspace/diff/summary**', route =>
    route.fulfill({
      json: {
        target: { source: 'uncommitted' },
        files: [{ path: 'README.md', changeKind: 'modified', additions: 2, deletions: 1, isBinary: false }],
        totalAdditions: 2,
        totalDeletions: 1,
        truncated: false,
      },
    }));
  await page.route('**/api/projects/ws-demo/workspace/diff/file**', route =>
    route.fulfill({
      json: {
        path: 'README.md',
        changeKind: 'modified',
        isBinary: false,
        oldContent: '# Old Title\n',
        newContent: diskContent,
      },
    }));

  await page.goto('/files?project=ws-demo&file=README.md');
  const treeRow = page.getByRole('treeitem', { name: /^README\.md/ });
  await expect(treeRow).toBeVisible();
  expect((await page.locator('.pierre-tree-wrap').boundingBox())!.height).toBeGreaterThan(100);

  // Verify right-side file tree placement (to the right of editor column)
  const editorBox = await page.locator('.editor-column').boundingBox();
  const treeBox = await page.locator('.file-tree-pane').boundingBox();
  expect(editorBox).not.toBeNull();
  expect(treeBox).not.toBeNull();
  expect(treeBox!.x).toBeGreaterThanOrEqual(editorBox!.x + editorBox!.width - 2);

  // Verify Live-Markdown preview mode renders README content and edits mark tab dirty
  const editor = page.getByRole('textbox', { name: '编辑 README.md' });
  await expect(editor).toContainText('Hello GitPulse');
  await editor.fill('# Hello GitPulse Updated\n\nSaved via Ctrl+S.\n');
  await expect(page.locator('.editor-tab .dirty-dot')).toBeVisible();

  // Save via Ctrl+S
  await page.keyboard.press('Control+s');
  await expect(page.locator('.editor-tab .dirty-dot')).toHaveCount(0);
  expect(diskContent).toContain('Hello GitPulse Updated');
  expect(saves).toHaveLength(1);
  expect(saves[0].expectedMtimeMs).toBe(saves[0].diskMtime);

  // Switch to Split Markdown mode & verify readonly preview renders right pane
  await page.getByRole('button', { name: '分屏', exact: true }).click();
  await expect(page.locator('.md-split-right')).toContainText('Hello GitPulse Updated');

  // Switch back to Preview and trigger 409 External Conflict banner
  await page.getByRole('button', { name: '预览', exact: true }).click();
  triggerConflict = true;
  await editor.fill('# Local Conflicting Draft\n');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.conflict-banner')).toContainText('文件在磁盘上已被外部修改');
  await page.getByRole('button', { name: '采用磁盘版本' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '丢弃本地修改' }).click();
  await expect(editor).toContainText('External Disk Change');
  await expect(page.locator('.conflict-banner')).toHaveCount(0);

  // Toggle Git Diff view
  await page.getByRole('button', { name: '显示变更' }).click();
  await expect(page.locator('.diff-compare-bar')).toBeVisible();
  await expect(page.locator('.diff-viewer-root')).toContainText('Old Title');

  // Search files via right-side search bar without losing browse mode
  const searchBox = page.getByRole('textbox', { name: '搜索项目文件' });
  await searchBox.fill('*.ts');
  await expect(page.locator('.search-results')).toContainText('main.ts');
  await page.locator('.search-results button').first().click();
  await expect(page.locator('.editor-tab')).toHaveCount(2);

  // Toggle right file tree with Ctrl+B
  await page.keyboard.press('Control+b');
  await expect(page.locator('.file-tree-pane')).toHaveCount(0);
  await page.keyboard.press('Control+b');
  await expect(page.locator('.file-tree-pane')).toBeVisible();

  const handle = page.getByRole('separator', { name: '调整文件树宽度' });
  await handle.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(handle).toHaveAttribute('aria-valuenow', '270');
  await page.keyboard.press('End');
  await expect(handle).toHaveAttribute('aria-valuenow', '420');
  await page.keyboard.press('Home');
  await expect(handle).toHaveAttribute('aria-valuenow', '200');
  await expect(page.locator('.file-tree-pane')).toHaveCSS('width', '200px');

  await treeRow.focus();
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: '打开文件' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: '在固定标签页打开' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: '复制绝对路径' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: '打开文件' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(treeRow).toBeFocused();

  await treeRow.click({ button: 'right' });
  await expect(menu).toBeFocused();
  await expect(menu.locator('[data-highlighted]')).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: '打开文件' })).toHaveAttribute('data-highlighted', '');
  await page.keyboard.press('Tab');
  await expect(menu).toHaveCount(0);
  await expect(treeRow).toBeFocused();

  await page.keyboard.press('Control+p');
  await expect(searchBox).toBeFocused();

  // main.ts was opened from search, so its row is already selected; double-clicking still pins it.
  const mainTab = page.locator('.editor-tab', { hasText: 'main.ts' });
  await expect(mainTab).toHaveClass(/preview/);
  await page.getByRole('treeitem', { name: /^main\.ts/ }).dblclick();
  await expect(mainTab).not.toHaveClass(/preview/);

  // Page shortcuts stay inert while another dialog owns the keyboard.
  await page.locator('.editor-tab', { hasText: 'README.md' }).click();
  await page.getByRole('button', { name: '显示变更' }).click();
  await editor.fill(`# Long\n\n${Array.from({ length: 160 }, (_, i) => `Line ${i + 1}`).join('\n\n')}\n`);
  const savesBefore = saves.length;
  const tabsBefore = await page.locator('.editor-tab').count();
  await page.keyboard.press('Control+k');
  const commands = page.getByRole('combobox', { name: '搜索页面与操作' });
  await expect(commands).toBeFocused();
  await page.keyboard.press('Control+s');
  await page.keyboard.press('Control+w');
  await page.keyboard.press('Escape');
  await expect(commands).toBeHidden();
  expect(saves).toHaveLength(savesBefore);
  await expect(page.locator('.editor-tab')).toHaveCount(tabsBefore);

  // Preview and source each keep their own scroll offset.
  const previewScroller = page.locator('.live-md-host .cm-scroller');
  const topLine = () => previewScroller.evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const lines = [...el.querySelectorAll('.cm-line')];
    return lines.find(line => line.textContent && line.getBoundingClientRect().top >= top)?.textContent ?? '';
  });
  // CodeMirror redraws its viewport a frame or two after a programmatic scroll.
  await previewScroller.evaluate(async (el) => {
    el.scrollTop = 1200;
    for (let i = 0; i < 4; i++)
      await new Promise(requestAnimationFrame);
  });
  const before = await topLine();
  expect(before).toMatch(/^Line \d+$/);
  await page.getByRole('button', { name: '源码', exact: true }).click();
  await expect(page.locator('.code-host')).toBeVisible();
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect.poll(topLine).toBe(before);

  // Entering and leaving Git Diff also preserves the latest preview scroll offset.
  await previewScroller.dispatchEvent('wheel', { bubbles: true, deltaY: 1200 });
  await previewScroller.evaluate(async (el) => {
    el.scrollTop = 2400;
    for (let i = 0; i < 4; i++)
      await new Promise(requestAnimationFrame);
  });
  const beforeDiff = await topLine();
  expect(beforeDiff).toMatch(/^Line \d+$/);
  expect(beforeDiff).not.toBe(before);
  await page.getByRole('button', { name: '显示变更' }).click();
  await expect(page.locator('.diff-viewer-root')).toBeVisible();
  await page.getByRole('button', { name: '显示变更' }).click();
  await expect.poll(topLine).toBe(beforeDiff);
});
