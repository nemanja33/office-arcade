import { TestBed } from '@angular/core/testing';
import { JoinPage } from './join-page';

describe('JoinPage stub', () => {
  it('renders its heading without zone.js', async () => {
    const fixture = TestBed.createComponent(JoinPage);
    await fixture.whenStable();
    const heading = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(heading?.textContent).toContain('Join or create a room');
  });
});
