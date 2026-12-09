const { Op } = require("sequelize");
const { TblFolderProject, DetailUsers, TblCompany } = require("../models");

const buildUserInclude = (extraWhere = null, required = false) => {
  const includeObj = {
    model: DetailUsers,
    as: "user",
    attributes: ["uuid", "username", "email", "role", "uuid_company"],
    required,
    include: TblCompany
      ? [
          {
            model: TblCompany,
            as: "company",
            attributes: ["uuid", "name"],
          },
        ]
      : [],
  };

  if (extraWhere) {
    includeObj.where = extraWhere;
  }

  return includeObj;
};

const hasFolderAccess = async (folder, uuid_user) => {
  if (!uuid_user) return true;
  if (String(folder.uuid_user) === String(uuid_user)) return true;

  const [requester, owner] = await Promise.all([
    DetailUsers.findOne({
      where: { uuid: uuid_user },
      attributes: ["uuid", "uuid_company"],
    }),
    DetailUsers.findOne({
      where: { uuid: folder.uuid_user },
      attributes: ["uuid", "uuid_company"],
    }),
  ]);

  const requesterCompany = requester?.uuid_company || null;
  const ownerCompany = owner?.uuid_company || null;

  return (
    Boolean(requesterCompany) &&
    Boolean(ownerCompany) &&
    String(requesterCompany) === String(ownerCompany)
  );
};

const CreateFolderProjectService = async ({ name, detail, uuid_user }) => {
  const newFolder = await TblFolderProject.create({
    name,
    detail,
    uuid_user,
  });

  const folderWithUser = await TblFolderProject.findOne({
    where: { uuid: newFolder.uuid },
    include: [buildUserInclude()],
  });

  return folderWithUser;
};

const GetAllFolderProjectService = async ({
  page = 1,
  size = 10,
  search = "",
  uuid_user = null,
}) => {
  const limit = parseInt(size, 10) || 10;
  const currentPage = parseInt(page, 10) || 1;
  const offset = (currentPage - 1) * limit;

  const where = {};

  if (search) {
    where.name = {
      [Op.iLike || Op.like]: `%${search}%`,
    };
  }

  let userInclude = buildUserInclude();

  if (uuid_user) {
    const requester = await DetailUsers.findOne({
      where: { uuid: uuid_user },
      attributes: ["uuid", "uuid_company"],
    });

    if (requester?.uuid_company) {
      // User tergabung dalam sebuah company: tampilkan semua folder milik seluruh user di company yang sama
      userInclude = buildUserInclude(
        { uuid_company: requester.uuid_company },
        true,
      );
    } else {
      // User belum masuk company: hanya tampilkan folder yang ia buat sendiri
      where.uuid_user = uuid_user;
    }
  }

  const { rows, count } = await TblFolderProject.findAndCountAll({
    where,
    include: [userInclude],
    limit,
    offset,
    order: [["createdAt", "DESC"]],
  });

  const totalPages = Math.ceil(count / limit);

  return {
    folders: rows,
    total_items: count,
    total_pages: totalPages,
    current_page: currentPage,
    size: limit,
  };
};

const GetDetailFolderProjectService = async (uuid) => {
  const folder = await TblFolderProject.findOne({
    where: { uuid },
    include: [buildUserInclude()],
  });

  if (!folder) {
    throw new Error("Folder project tidak ditemukan");
  }

  return folder;
};

const UpdateFolderProjectService = async (
  uuid,
  { name, detail },
  uuid_user,
) => {
  const folder = await TblFolderProject.findOne({
    where: { uuid },
  });

  if (!folder) {
    throw new Error("Folder project tidak ditemukan");
  }

  const allowed = await hasFolderAccess(folder, uuid_user);
  if (!allowed) {
    throw new Error(
      "Anda tidak memiliki akses untuk mengubah folder project ini",
    );
  }

  if (name !== undefined) folder.name = name;
  if (detail !== undefined) folder.detail = detail;

  await folder.save();

  const updatedFolder = await TblFolderProject.findOne({
    where: { uuid },
    include: [buildUserInclude()],
  });

  return updatedFolder;
};

const DeleteFolderProjectService = async (uuid, uuid_user) => {
  const folder = await TblFolderProject.findOne({
    where: { uuid },
  });

  if (!folder) {
    throw new Error("Folder project tidak ditemukan");
  }

  const allowed = await hasFolderAccess(folder, uuid_user);
  if (!allowed) {
    throw new Error(
      "Anda tidak memiliki akses untuk menghapus folder project ini",
    );
  }

  await folder.destroy();

  return { uuid };
};

module.exports = {
  CreateFolderProjectService,
  GetAllFolderProjectService,
  GetDetailFolderProjectService,
  UpdateFolderProjectService,
  DeleteFolderProjectService,
};
