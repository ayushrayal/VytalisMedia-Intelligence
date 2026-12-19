import React from "react";
import AccountCard from "../../../components/shared/account-card.jsx";
import metaLogoImg from "../../../assets/mobile.png";

/** Connected Meta ad account card (set active, edit, delete). */
export const MetaAccountCard = ({ account, isActive, onSetActive, onEdit, onDelete, isSwitching }) => {
  const formattedDate = account.connectedAt
    ? new Date(account.connectedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : null;
  return (
    <AccountCard
      logo={<img src={metaLogoImg} alt="" />}
      name={account.accountName}
      idLabel="ID"
      idValue={account.accountId}
      facts={formattedDate ? [{ label: "Connected", value: formattedDate }, { label: "Platform", value: "Meta Ads" }] : [{ label: "Platform", value: "Meta Ads" }]}
      isActive={isActive}
      busy={isSwitching}
      onSetActive={() => onSetActive(account.accountId)}
      onEdit={() => onEdit(account)}
      onDelete={() => onDelete(account)}
    />
  );
};

export default MetaAccountCard;
