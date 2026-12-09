const { DetailUsers } = require("../models");

/**
 * Mengambil uuid_company milik user dari tabel proyeksi tbl_users di GIS DB.
 */
const getUserCompanyUuid = async (uuid_user) => {
  if (!uuid_user) return null;
  const user = await DetailUsers.findOne({
    where: { uuid: uuid_user },
    attributes: ["uuid", "uuid_company"],
  });
  return user?.uuid_company || null;
};

/**
 * Memeriksa apakah requester berhak mengakses resource milik ownerUuid:
 * - Diizinkan jika requester adalah pemilik langsung (ownerUuid === requesterUuid), ATAU
 * - Diizinkan jika owner dan requester berada dalam 1 company yang sama (uuid_company sama & non-null), apapun role-nya.
 * - Ditolak jika berbeda company atau salah satu belum masuk company (selain pemilik langsung).
 */
const hasSameCompanyAccess = async (ownerUuid, requesterUuid) => {
  if (!requesterUuid) return false;
  if (ownerUuid && String(ownerUuid) === String(requesterUuid)) return true;

  const [requesterCompany, ownerCompany] = await Promise.all([
    getUserCompanyUuid(requesterUuid),
    getUserCompanyUuid(ownerUuid),
  ]);

  return (
    Boolean(requesterCompany) &&
    Boolean(ownerCompany) &&
    String(requesterCompany) === String(ownerCompany)
  );
};

module.exports = {
  getUserCompanyUuid,
  hasSameCompanyAccess,
};
