import type { Story } from '@ladle/react';
import { addition, additionTheme } from '@tests/factories/anyProgram';
import AdditionCard from './index';

const themesNamed = (...names: string[]) => names.map((name) => additionTheme({ name }));

/** Cards at a phone's two-column width: two themes, many themes, and long names. */
export const Cards: Story = () => (
  <div className="grid w-[376px] grid-cols-2 gap-3 p-3">
    <AdditionCard
      addition={addition({ title: 'Found A', themes: themesNamed('musical', 'princess') })}
      onOpen={() => {}}
    />
    <AdditionCard
      addition={addition({
        title: 'Disenchanted',
        year: 2022,
        themes: themesNamed('musical', 'princess', 'magic', 'wish', 'sequel'),
      })}
      onOpen={() => {}}
    />
    <AdditionCard
      addition={addition({
        title: 'An Extraordinarily Long Title That Keeps Going Past Any Sensible Width',
        themes: themesNamed('independent cinema and its makers', 'based on a true story', 'war'),
      })}
      onOpen={() => {}}
    />
  </div>
);
