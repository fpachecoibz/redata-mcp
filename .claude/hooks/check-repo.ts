/**
 * Stop hook that keeps an agent working until the checks of the whole repository pass.
 *
 * Declare it in the agent's frontmatter. Each argument after the script is a command. Commands run
 * in order, without a shell. The agent is shown the output of those that fail and cannot finish
 * until all of them pass.
 *
 * ```yaml
 * hooks:
 *   Stop:
 *     - hooks:
 *         - type: command
 *           command: node
 *           args:
 *             - ${CLAUDE_PROJECT_DIR}/.claude/hooks/check-repo.ts
 *             - bun run format:check
 *             - bun run lint
 *             - bun run typecheck
 *             - bun run test
 * ```
 */
import { spawnSync } from 'node:child_process';
import { text } from 'node:stream/consumers';

/**
 * Fields of the Stop input that the hook reads.
 */
type HookInput = {
  /**
   * Directory the agent is working in.
   */
  readonly cwd: string;
};

const commands = process.argv.slice(2);

const { cwd }: HookInput = JSON.parse(await text(process.stdin));

for (const command of commands) {
  const [name = '', ...args] = command.split(' ');

  const { error, status, stderr, stdout } = spawnSync(name, args, { cwd, encoding: 'utf8' });

  if (status !== 0) {
    console.error(`"${command}" failed:\n${error?.message ?? `${stdout}${stderr}`}`);
    process.exitCode = 2;
  }
}
