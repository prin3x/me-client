import React, { ReactElement } from "react";
import Image from "next/image";
import CompanyPolicyHero from "../../components/company-policy/CompanyPolicyHero";
import LayoutHOC from "../../layout/LayoutHOC";

const PAGE_COUNT = 36;
const pages = Array.from({ length: PAGE_COUNT }, (_, i) => i + 1);

interface Props {}

function CompanyPolicyPage({}: Props): ReactElement {
  return (
    <LayoutHOC>
      <div>
        <CompanyPolicyHero />
        <div className="container mx-auto py-5 mt-10">
          <div className="mx-auto w-full max-w-[900px] flex flex-col gap-4 px-2">
            {pages.map((n) => (
              <div
                key={n}
                className="rounded-xl overflow-hidden border-[3px] border-primary"
              >
                <Image
                  src={`/assets/company-policy/${n}.png`}
                  alt={`Company policy page ${n}`}
                  width={1414}
                  height={2000}
                  layout="responsive"
                  sizes="(max-width: 900px) 100vw, 900px"
                  priority={n === 1}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </LayoutHOC>
  );
}

export default CompanyPolicyPage;
