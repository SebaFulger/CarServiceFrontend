import { Injectable } from '@angular/core';
import { DefaultUrlSerializer, UrlTree } from '@angular/router';

/**
 * Pages are given the parameters of the address as text. The router would hand over a list for one that is
 * there twice, so only the first counts. What stands after "#" is a one-time token, which `EmailLink` has
 * taken by now and the router must not see: it would write it back into the address.
 */
@Injectable({ providedIn: 'root' })
export class AddressReader extends DefaultUrlSerializer {
  override parse(address: string): UrlTree {
    const tree = super.parse(address.split('#', 1)[0]);
    const parameters = tree.queryParams as Record<string, string | string[]>;
    for (const [name, value] of Object.entries(parameters)) {
      parameters[name] = typeof value === 'string' ? value : value[0];
    }
    return tree;
  }
}
