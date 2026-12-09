const {
  reciverMessageData,
  reprocessDLQMessages,
} = require("./message-broker.pkg");
const {
  getChannel,
  onChannelReady,
} = require("../../config/message-broker.config");
const { DetailUsers, TblCompany, Sequelize } = require("../../models");

let consumerRegistered = false;

const consumeUserActivatedQueue = async () => {
  await reciverMessageData(["gis_user_activated"], async (msg) => {
    if (!msg) return;

    const payload = JSON.parse(msg.content.toString());
    console.log(
      "[gis-service] Received 'gis_user_activated' payload:",
      payload,
    );
    const { uuid, username, email, role, event_type } = payload;

    if (!uuid) {
      console.warn(
        "[gis-service] Missing uuid in message payload, skipping message",
      );
      return;
    }

    const existingUser = await DetailUsers.findOne({ where: { uuid } });
    if (!existingUser) {
      const targetUsername =
        username || (email ? email.split("@")[0] : "unknown");
      const duplicateUser = await DetailUsers.findOne({
        where: Sequelize.or({ username: targetUsername }, { email: email || "" }),
      });
      if (duplicateUser) {
        console.warn(
          `[gis-service] Skipping 'gis_user_activated' for uuid ${uuid}: username '${targetUsername}' or email '${email}' already exists (uuid: ${duplicateUser.uuid}).`,
        );
        return;
      }

      await DetailUsers.create({
        uuid,
        username: targetUsername,
        email: email || "",
        role: role || "GUEST",
        event_type: event_type || "EVENT_ACTIVATION_USER",
      });
      console.log(
        `[gis-service] Successfully created DetailUsers for uuid: ${uuid}`,
      );
    } else {
      console.warn(
        `[gis-service] DetailUsers record for uuid ${uuid} already exists.`,
      );
    }
  });
};

const consumeUserUpdatedQueue = async () => {
  await reciverMessageData(["gis_user_update"], async (msg) => {
    if (!msg) return;

    const payload = JSON.parse(msg.content.toString());
    console.log(
      "[gis-service] Received 'gis_user_update' payload:",
      payload,
    );
    const { uuid, username, email, role, uuid_company, event_type } = payload;

    if (!uuid) {
      console.warn(
        "[gis-service] Missing uuid in message payload, skipping message",
      );
      return;
    }

    let resolvedCompanyUuid = undefined;
    if (Object.prototype.hasOwnProperty.call(payload, "uuid_company")) {
      if (uuid_company === null || uuid_company === "") {
        resolvedCompanyUuid = null;
      } else if (TblCompany) {
        const companyExists = await TblCompany.findOne({
          where: { uuid: uuid_company },
          attributes: ["uuid"],
        });
        if (companyExists) {
          resolvedCompanyUuid = uuid_company;
        } else {
          console.warn(
            `[gis-service] Company uuid ${uuid_company} not yet synced in GIS DB, skipping uuid_company update for user ${uuid}.`,
          );
        }
      }
    }

    const user = await DetailUsers.findOne({ where: { uuid } });
    if (user) {
      const updateData = {};
      if (username) updateData.username = username;
      if (email) updateData.email = email;
      if (role) updateData.role = role;
      if (event_type) updateData.event_type = event_type;
      if (resolvedCompanyUuid !== undefined) {
        updateData.uuid_company = resolvedCompanyUuid;
      }
      if (Object.keys(updateData).length > 0) {
        await user.update(updateData);
        console.log(
          `[gis-service] Successfully updated DetailUsers for uuid: ${uuid}`,
          updateData,
        );
      }
    } else {
      console.warn(
        `[gis-service] DetailUsers record for uuid ${uuid} not found. Auto-creating record.`,
      );
      await DetailUsers.create({
        uuid,
        username: username || (email ? email.split("@")[0] : "unknown"),
        email: email || "",
        role: role || "GUEST",
        event_type: event_type || "EVENT_UPDATE_USER_SERVICE",
        uuid_company: resolvedCompanyUuid ?? null,
      });
      console.log(
        `[gis-service] Auto-created DetailUsers for uuid: ${uuid}`,
      );
    }
  });
};

/**
 * Listens to 'gis_user_activated' and 'gis_user_update' queues from RabbitMQ,
 * synchronizes username/email in the GIS database, and auto-replays DLQ messages on startup.
 */
const listenUserUpdatedQueue = async () => {
  if (consumerRegistered) return;
  consumerRegistered = true;

  const startListener = async () => {
    await consumeUserActivatedQueue();
    await consumeUserUpdatedQueue();
    setTimeout(async () => {
      try {
        await reprocessDLQMessages("gis_user_activated");
        await reprocessDLQMessages("gis_user_update");
      } catch (dlqErr) {
        console.error("[gis-service] Auto DLQ replay error:", dlqErr.message);
      }
    }, 3000);
  };

  onChannelReady(startListener);

  try {
    if (getChannel()) await startListener();
  } catch (error) {
    console.error(
      "[gis-service] Failed to start user event listener:",
      error.message,
    );
  }
};

module.exports = {
  listenUserUpdatedQueue,
};
