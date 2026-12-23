/**
 * PreToolUse hook that blocks an agent from writing outside the paths it owns.
 *
 * Declare it in the agent's frontmatter. Each argument after the script is a glob the agent may
 * write to, relative to the repository root. Dotfiles only match a glob that names the dot.
 *
 * ```yaml
 * hooks:
 *   PreToolUse:
 *     - matcher: Write|Edit|NotebookEdit
 *       hooks:
 *         - type: command
 *           command: node
 *           args:
 *             - ${CLAUDE_PROJECT_DIR}/.claude/hooks/restrict-writes.ts
 *             - src/tools/**
 *           onFailure: block
 * ```
 *
 * It does not cover files written through Bash.
 */
import { execFileSync } from 'node:child_process';
import { matchesGlob, relative } from 'node:path';
import { text } from 'node:stream/consumers';

/**
 * Fields of the PreToolUse input that the hook reads.
 */
type HookInput = {
  /**
   * Directory the agent is working in.
   */
  readonly cwd: string;

  /**
   * Arguments of the tool call.
   */
  readonly tool_input: {
    /**
     * Absolute path of the file that Write or Edit targets.
     */
    readonly file_path?: string;

    /**
     * Absolute path of the notebook that NotebookEdit targets.
     */
    readonly notebook_path?: string;
  };
};

const allowedGlobs = process.argv.slice(2);

/**
 * Checks the tool call received on stdin.
 *
 * @throws {Error} If the call writes outside the allowed globs, or its target cannot be determined.
 */
const checkWrite = async () => {
  const { cwd, tool_input: toolInput }: HookInput = JSON.parse(await text(process.stdin));
  const target = toolInput.file_path ?? toolInput.notebook_path;

  if (!target) {
    throw new Error('the tool call has no file path');
  }

  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    cwd,
    encoding: 'utf8',
  }).trimEnd();

  const path = relative(root, target);

  if (!allowedGlobs.some((glob) => matchesGlob(path, glob))) {
    throw new Error(
      `${path} is outside the paths this agent may write to: ${allowedGlobs.join(', ') || 'none'}`,
    );
  }
};

try {
  await checkWrite();
} catch (error) {
  console.error(`Write blocked: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
