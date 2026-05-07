export class InventoryDomainError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "InventoryDomainError";
  }
}
