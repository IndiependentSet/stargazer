import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CONTROLLER } from '../../domain/legal';
import { langFrom } from './lang';
import { LegalPage } from './LegalPage';
import { PRIVACY } from './privacy';
import { TERMS } from './terms';

describe('the legal pages', () => {
  it('follow the address, then the browser', () => {
    expect(langFrom('?lang=en', 'it-IT')).toBe('en');
    expect(langFrom('', 'it-IT')).toBe('it');
    expect(langFrom('?lang=xx', 'fr')).toBe('en');
  });

  it.each([PRIVACY, TERMS])('say the same things in both languages, and who to write to', doc => {
    expect(doc.text.it.sections.map(s => s.body.map(b => (Array.isArray(b) ? b.length : 0)))).toEqual(doc.text.en.sections.map(s => s.body.map(b => (Array.isArray(b) ? b.length : 0))));
    for (const text of Object.values(doc.text)) {
      expect(JSON.stringify(text)).toContain(CONTROLLER.name);
      expect(JSON.stringify(text)).toContain(CONTROLLER.email);
    }
  });

  it('switch language in place', async () => {
    render(<LegalPage doc={PRIVACY} />);
    await userEvent.click(screen.getByRole('button', { name: 'Italiano' }));
    expect(screen.getByRole('heading', { name: 'I tuoi diritti' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('it');
  });
});
