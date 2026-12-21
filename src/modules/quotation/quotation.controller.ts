import type { RequestHandler } from "express";
import { handleError, sendResponse } from "../../utils/apiResponse.js";
import * as service from "./quotation.service.js";
import { id } from "./quotation.validation.js";
import { pdf } from "./quotation.pdf.js";

export function endpoint(action: string): RequestHandler {
  return async (req, res) => {
    const { companyId, id: user } = res.locals.authUser;
    try {
      const key =
        req.params.id === undefined ? undefined : id.parse(req.params.id);
      if (action === "list") {
        const { rows, pagination } = await service.list(companyId, req.query);
        sendResponse(res, 200, "Quotations", rows, pagination);
        return;
      }
      if (action === "pdf") {
        const q = await service.detail(companyId, key!);
        const file = await pdf(q);
        res
          .attachment(q.quotationNo + ".pdf")
          .type("application/pdf")
          .send(file);
        return;
      }
      const data =
        action === "options"
          ? await service.options(companyId)
          : action === "detail"
            ? await service.detail(companyId, key!)
            : await service.change(companyId, user, action, req.body, key);
      if ("subtotal" in data)
        Object.assign(data, {
          itemDiscounts: data.subtotal
            .minus(data.discountAmount)
            .minus(data.taxableAmount),
        });
      sendResponse(
        res,
        ["create", "duplicate"].includes(action) ? 201 : 200,
        "Quotation",
        data,
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.constructor === Error &&
        action !== "pdf"
      )
        sendResponse(res, 400, error.message);
      else handleError(res, error);
    }
  };
}
