// Over the limit for connections, nginx closes them without an answer. The log has to say so, but a flood must not fill it.
function firstInAMinute(connection) {
  return ngx.shared.refusals.add(connection.remoteAddress, 'yes') ? 'yes' : '';
}

export default { firstInAMinute };
