import { describe, expect, it } from "vitest";
import { checkHlCsvUpload, ownerFromHlClientName } from "@/features/markets/lib/hlUploadGuard";

const ALEX_SIPP = `Portfolio Summary
Client Name:,Mr Alex Doe
Client Number:,1234567

Trade date,Settle date,Reference,Description,Unit cost (p),Quantity,Value (£)
"04/11/2026","04/11/2026","MANAGE FEE","HL SIPP To A/C 01C0123456720","n/a","n/a","-12.50"
`;

const QUIET = `Portfolio Summary
Client Name:,Mrs Sam Doe
Client Number:,111

Trade date,Settle date,Reference,Description,Unit cost (p),Quantity,Value (£)
"30/11/2026","02/12/2026","S1","Unilever plc 1 @  100","100","1","10.00"
`;

describe("HL CSV owner and account check", () => {
  it("matches the client name to one person", () => {
    expect(ownerFromHlClientName("Mr Alex Doe")).toBe("Alex");
    expect(ownerFromHlClientName("Mrs Sam Doe")).toBe("Sam");
    expect(ownerFromHlClientName("Mr I Doe")).toBeNull();
    expect(ownerFromHlClientName(null)).toBeNull();
  });

  it("asks when Sam is selected but the file is Alex's SIPP", () => {
    const check = checkHlCsvUpload(ALEX_SIPP, "Sam");
    expect(check.confidentAccount).toBe(true);
    expect(check.account).toBe("SIPP");
    expect(check.fileOwner).toBe("Alex");
    expect(check.clientNumber).toBe("1234567");
    expect(check.ownerClash).toBe(true);
    expect(check.needsConfirm).toBe(true);
  });

  it("imports without asking when the selected person matches a file that names the account", () => {
    const check = checkHlCsvUpload(ALEX_SIPP, "Alex");
    expect(check.needsConfirm).toBe(false);
    expect(check.ownerClash).toBe(false);
  });

  it("asks for the account when the file names neither ISA nor SIPP", () => {
    const check = checkHlCsvUpload(QUIET, "Sam");
    expect(check.confidentAccount).toBe(false);
    expect(check.account).toBeNull();
    expect(check.fileOwner).toBe("Sam");
    expect(check.ownerClash).toBe(false);
    expect(check.needsConfirm).toBe(true);
  });

  it("asks for both when the account is unknown and the person does not match", () => {
    const check = checkHlCsvUpload(QUIET, "Alex");
    expect(check.needsConfirm).toBe(true);
    expect(check.ownerClash).toBe(true);
    expect(check.confidentAccount).toBe(false);
  });
});
