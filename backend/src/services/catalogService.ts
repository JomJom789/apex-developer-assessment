import {
  customerSchema,
  partSchema,
  unitSchema,
  updateCustomerSchema,
  updatePartSchema,
  updateUnitSchema,
  type Actor,
  type CustomerInput,
  type ListQuery,
  type PartInput,
  type UnitInput,
} from '@apex/shared';
import { NotFoundError, ValidationError } from '../lib/errors';
import type { Repository } from '../repositories';
import { assertCan } from './permissions';

/** Master data: parts catalogue, units (trailers / railcars) and customers. */
export class CatalogService {
  constructor(private readonly repo: Repository) {}

  /* ---------- Parts ---------- */

  pageParts(q: ListQuery) {
    return this.repo.pageParts(q);
  }
  async getPart(id: string) {
    const p = await this.repo.getPart(id);
    if (!p) throw new NotFoundError('Part');
    return p;
  }
  createPart(input: PartInput, actor: Actor) {
    assertCan(actor, 'catalog:manage');
    return this.repo.createPart(partSchema.parse(input));
  }
  async updatePart(id: string, input: Partial<PartInput>, actor: Actor) {
    assertCan(actor, 'catalog:manage');
    return this.repo.updatePart(id, updatePartSchema.parse(input));
  }
  async deletePart(id: string, actor: Actor) {
    assertCan(actor, 'catalog:manage');
    const part = await this.getPart(id);
    await this.repo.deletePart(id);
    return part;
  }

  /* ---------- Units ---------- */

  pageUnits(q: ListQuery) {
    return this.repo.pageUnits(q);
  }
  async getUnit(id: string) {
    const u = await this.repo.getUnit(id);
    if (!u) throw new NotFoundError('Unit');
    return u;
  }
  private async assertCustomer(id: string | undefined) {
    if (id && !(await this.repo.getCustomer(id))) throw new ValidationError('Unknown customer');
  }
  async createUnit(input: UnitInput, actor: Actor) {
    assertCan(actor, 'catalog:manage');
    const data = unitSchema.parse(input);
    await this.assertCustomer(data.customerId);
    return this.repo.createUnit(data);
  }
  async updateUnit(id: string, input: Partial<UnitInput>, actor: Actor) {
    assertCan(actor, 'catalog:manage');
    const data = updateUnitSchema.parse(input);
    await this.assertCustomer(data.customerId);
    return this.repo.updateUnit(id, data);
  }
  async deleteUnit(id: string, actor: Actor) {
    assertCan(actor, 'catalog:manage');
    const unit = await this.getUnit(id);
    await this.repo.deleteUnit(id);
    return unit;
  }

  /* ---------- Customers ---------- */

  pageCustomers(q: ListQuery) {
    return this.repo.pageCustomers(q);
  }
  async getCustomer(id: string) {
    const c = await this.repo.getCustomer(id);
    if (!c) throw new NotFoundError('Customer');
    return c;
  }
  createCustomer(input: CustomerInput, actor: Actor) {
    assertCan(actor, 'catalog:manage');
    return this.repo.createCustomer(customerSchema.parse(input));
  }
  updateCustomer(id: string, input: Partial<CustomerInput>, actor: Actor) {
    assertCan(actor, 'catalog:manage');
    return this.repo.updateCustomer(id, updateCustomerSchema.parse(input));
  }
  async deleteCustomer(id: string, actor: Actor) {
    assertCan(actor, 'catalog:manage');
    const c = await this.getCustomer(id);
    await this.repo.deleteCustomer(id);
    return c;
  }
}
