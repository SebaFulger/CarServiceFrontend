import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { PhoneLink } from './phone-link';

describe('PhoneLink', () => {
  it.each([
    ['0744 118 203', 'tel:0744118203'],
    ['0744 118 203 / 0264 555 018', 'tel:0744118203'],
    ['0264/555.018', 'tel:0264555018'],
    ['+40 744 118 203', 'tel:+40744118203'],
    ['0744/118/203', 'tel:0744118203'],
    ['/0744118203', 'tel:0744118203'],
    ['0264/555018/0744118203', 'tel:0264555018'],
    ['+40 (0)744 118 203', 'tel:+40744118203'],
    ['(+40)(0)744 118 203 / 0264 555 018', 'tel:+40744118203'],
    ['(0744) 118 203', 'tel:0744118203'],
  ])('calls the first number of "%s"', async (phone, link) => {
    const fixture = TestBed.createComponent(PhoneLink);
    fixture.componentRef.setInput('phone', phone);
    await fixture.whenStable();

    expect(screen.getByRole('link', { name: phone }).getAttribute('href')).toBe(link);
  });
});
