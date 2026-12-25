import type { Figure } from './highest.ts';

const summerMonths = new Set(['06', '07', '08', '09']);

/**
 * Tells whether a figure is of the summer, as REData splits the year: June to September.
 *
 * @param figure - Figure to check.
 * @returns Whether it is.
 */
export const isInSummer = (figure: Figure) => summerMonths.has(figure.day.slice(5, 7));

/**
 * Tells whether a figure is of the winter, as REData splits the year: October to May.
 *
 * @param figure - Figure to check.
 * @returns Whether it is.
 */
export const isInWinter = (figure: Figure) => !isInSummer(figure);
