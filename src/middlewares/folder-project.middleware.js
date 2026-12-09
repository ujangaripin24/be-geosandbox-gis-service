const { TblFolderProject, DetailUsers } = require("../models");
const { formatError } = require("../pkg/error-formatter.pkg");

/**
 * Memeriksa akses folder berdasarkan kepemilikan atau kesamaan company (multi-tenant).
 * - Jika requester dan pembuat folder berada di 1 company yang sama (uuid_company sama & non-null) -> DIIZINKAN (apapun role-nya).
 * - Jika requester adalah pembuat folder sendiri -> DIIZINKAN.
 * - Selain itu -> DITOLAK (403 Forbidden).
 */
const checkFolderOwnership = async (req, res, next) => {
  try {
    const { uuid } = req.params;
    const uuid_user = req.user?.uuid;

    if (!uuid) {
      return res
        .status(400)
        .json(formatError("Parameter UUID tidak ditemukan", "uuid"));
    }

    if (!uuid_user) {
      return res
        .status(401)
        .json(formatError("Unauthorized access", "auth"));
    }

    const [folder, requester] = await Promise.all([
      TblFolderProject.findOne({
        where: { uuid },
        include: [
          {
            model: DetailUsers,
            as: "user",
            attributes: ["uuid", "username", "email", "uuid_company"],
          },
        ],
      }),
      DetailUsers.findOne({
        where: { uuid: uuid_user },
        attributes: ["uuid", "uuid_company"],
      }),
    ]);

    if (!folder) {
      return res
        .status(404)
        .json(formatError("Folder project tidak ditemukan", "uuid"));
    }

    const isOwner = String(folder.uuid_user) === String(uuid_user);
    const requesterCompany = requester?.uuid_company || null;
    const folderCompany = folder.user?.uuid_company || null;
    const isSameCompany =
      Boolean(requesterCompany) &&
      Boolean(folderCompany) &&
      String(requesterCompany) === String(folderCompany);

    if (!isOwner && !isSameCompany) {
      return res
        .status(403)
        .json(
          formatError(
            "Anda tidak memiliki akses untuk folder project ini (berbeda company)",
            "forbidden",
          ),
        );
    }

    req.folder = folder;
    req.userCompany = requesterCompany;
    next();
  } catch (error) {
    console.error("Error in checkFolderOwnership middleware:", error.message);
    return res
      .status(500)
      .json(formatError("Terjadi kesalahan pada server", "server"));
  }
};

module.exports = {
  checkFolderOwnership,
};
