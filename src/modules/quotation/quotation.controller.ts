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
      const orders = !!res.locals.companyAccess.features.orders;
      if (action === "summary") {
        sendResponse(
          res,
          200,
          "Quotation dashboard",
          await service.summary(companyId),
        );
        return;
      }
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
          ? await service.options(companyId, orders)
          : action === "detail"
            ? await service.detail(companyId, key!)
            : await service.change(companyId, user, action, req.body, key);
      if (!orders && "order" in data) data.order = null;
      sendResponse(
        res,
        ["create", "duplicate"].includes(action) ? 201 : 200,
        "Quotation",
        "subtotal" in data && !("itemDiscounts" in data)
          ? service.withItemDiscounts(data)
          : data,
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
