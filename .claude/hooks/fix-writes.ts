/**
 * PostToolUse hook that runs fixers, such as a linter or a formatter, on each file an agent writes.
 *
 * Declare it in the agent's frontmatter. Each argument after the script is a command, which runs with
 * the written file as its last argument. Commands run in order, without a shell, and can use the
 * binaries in `node_modules/.bin`. The agent is shown the output of those that fail.
 *
 * ```yaml
 * hooks:
 *   PostToolUse:
 *     - matcher: Write|Edit
 *       hooks:
 *         - type: command
 *           command: node
 *           args:
 *             - ${CLAUDE_PROJECT_DIR}/.claude/hooks/fix-writes.ts
 *             - oxlint --fix --no-error-on-unmatched-pattern
 *             - oxfmt --no-error-on-unmatched-pattern
 * ```
 */
import { spawnSync } from 'node:child_process';
import { delimiter, join } from 'node:path';
import { text } from 'node:stream/consumers';

/**
 * Fields of the PostToolUse input that the hook reads.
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
     * Absolute path of the written file.
     */
    readonly file_path: string;
  };
};

const commands = process.argv.slice(2);
const binaries = join(import.meta.dirname, '../../node_modules/.bin');
const env = { ...process.env, PATH: `${binaries}${delimiter}${process.env['PATH']}` };

const { cwd, tool_input: toolInput }: HookInput = JSON.parse(await text(process.stdin));

for (const command of commands) {
  const [name = '', ...args] = command.split(' ');

  const { error, status, stderr, stdout } = spawnSync(name, [...args, toolInput.file_path], {
    cwd,
    encoding: 'utf8',
    env,
  });

  if (status !== 0) {
    console.error(`"${command}" failed:\n${error?.message ?? `${stdout}${stderr}`}`);
    process.exitCode = 2;
  }
}
