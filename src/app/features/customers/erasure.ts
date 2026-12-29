import { inject, Injectable } from '@angular/core';
import { forkJoin, from, map, mergeMap, Observable, of, reduce, switchMap } from 'rxjs';
import { CustomersApi } from '../../core/api/customers-api';
import { FilesApi } from '../../core/api/files-api';
import { Customer, Vehicle, VehiclePage } from '../../core/api/models';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { PAGE_SIZE } from '../../core/layout/list-address';

interface Amount {
  readonly jobs: number;
  readonly files: number;
}

/** What goes with a customer. */
export interface Erasure {
  readonly customer: Customer;
  readonly vehicles: VehiclePage;
  /** Left out for a company with more vehicles than fit on a page. */
  readonly amount?: Amount;
}

const AT_ONCE = 4;

/**
 * Finds out what an erasure takes with it. The API counts work and files only for one vehicle at a time. Asking for
 * the export would be one request, but would also stand in the log as a download that nobody made.
 */
@Injectable({ providedIn: 'root' })
export class Erasures {
  private readonly customersApi = inject(CustomersApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly filesApi = inject(FilesApi);

  of(id: string): Observable<Erasure> {
    return forkJoin({
      customer: this.customersApi.get(id),
      vehicles: this.vehiclesApi.list({ customerId: id, page: 0, size: PAGE_SIZE }),
    }).pipe(
      switchMap(({ customer, vehicles }) =>
        vehicles.totalPages > 1
          ? of({ customer, vehicles })
          : this.amountOf(vehicles.items).pipe(map((amount) => ({ customer, vehicles, amount }))),
      ),
    );
  }

  private amountOf(vehicles: readonly Vehicle[]): Observable<Amount> {
    return from(vehicles).pipe(
      mergeMap(({ id: vehicleId }) => {
        const query = { vehicleId, page: 0, size: 1 };
        return forkJoin([this.recordsApi.list(query), this.filesApi.list(query)]);
      }, AT_ONCE),
      reduce(
        (sum, [work, files]) => ({
          jobs: sum.jobs + work.totalItems,
          files: sum.files + files.totalItems,
        }),
        { jobs: 0, files: 0 },
      ),
    );
  }
}
