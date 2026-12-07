import { describe, expect, it } from 'vitest';
import { AddressBar, type AddressParams } from '../addressBar';

describe('AddressBar', () => {
  it('still sends the next change after the router fails a send', async () => {
    const sent: AddressParams[] = [];
    let fail = true;
    const bar = new AddressBar(
      {
        send: (params) => {
          sent.push(params);
          return fail ? Promise.reject(new Error('route failed')) : Promise.resolve(true);
        },
        address: () => ({}),
      },
      {}
    );

    bar.ask(() => ({ tab: 'series' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    fail = false;
    bar.ask((address) => ({ ...address, movieSort: 'year_desc' }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sent.at(-1)).toEqual({ movieSort: 'year_desc' });
  });
});
