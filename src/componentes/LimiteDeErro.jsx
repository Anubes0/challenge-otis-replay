import { Component } from 'react';

// Se um registro malformado quebrar uma tela, só aquela área mostra o erro; o resto do app continua.
// `chave` muda a cada endereço: ao navegar para outra tela, o limite é reiniciado.
export default class LimiteDeErro extends Component {
  constructor(props) {
    super(props);
    this.state = { erro: null, chave: props.chave };
  }

  static getDerivedStateFromError(erro) {
    return { erro };
  }

  static getDerivedStateFromProps(props, state) {
    return props.chave !== state.chave ? { erro: null, chave: props.chave } : null;
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="estado-erro" role="alert">
        <h2>Não foi possível mostrar esta tela</h2>
        <p>Algum registro desta parte está num formato inesperado. Os dados salvos não foram alterados.</p>
        <p className="texto-apoio mb-0">Detalhe técnico: {this.state.erro.message}</p>
      </div>
    );
  }
}
