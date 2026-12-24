import { Injectable } from '@angular/core';
import { DefaultUrlSerializer, UrlTree } from '@angular/router';

/**
 * Pages are given the parameters of the address as text. The router would hand over a list for one that is
 * there twice, so only the first counts.
 */
@Injectable({ providedIn: 'root' })
export class AddressReader extends DefaultUrlSerializer {
  override parse(address: string): UrlTree {
    const tree = super.parse(address);
    const parameters = tree.queryParams as Record<string, string | string[]>;
    for (const [name, value] of Object.entries(parameters)) {
      parameters[name] = typeof value === 'string' ? value : value[0];
    }
    return tree;
  }
}
